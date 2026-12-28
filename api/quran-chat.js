export const config = { maxDuration: 30 };

const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const PREFERRED_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.5-flash';
const REFS_MARKER = '---REFS---';
const STREAM_HOLD_BACK = 12;

const MAX_QUESTION_LENGTH = 500;
const MAX_HISTORY_ITEMS = 6;
const MAX_REFERENCES = 3;
const MAX_BODY_BYTES = 16 * 1024;
const REQUEST_TIMEOUT_MS = 25000;

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateLimitStore = new Map();

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;
const responseCache = new Map();

function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(ip) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (rateLimitStore.size > 500) {
    for (const [key, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((t) => t > windowStart);
      if (fresh.length === 0) rateLimitStore.delete(key);
      else rateLimitStore.set(key, fresh);
    }
  }

  const timestamps = (rateLimitStore.get(ip) || []).filter((t) => t > windowStart);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitStore.set(ip, timestamps);
    return true;
  }

  timestamps.push(now);
  rateLimitStore.set(ip, timestamps);
  return false;
}

function getCachedResponse(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedResponse(key, value) {
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function buildSystemInstruction(currentSurah) {
  const contextLine =
    currentSurah && currentSurah.number && currentSurah.name
      ? `Konteks bacaan saat ini: QS. ${currentSurah.number} (${currentSurah.name}).`
      : '';

  return `Asisten studi Al-Qur'an berbahasa Indonesia. ${contextLine}
Jawab sangat ringkas, jelas, dan jujur (maksimal 2 paragraf pendek).
Aturan:
- Jangan mengarang nomor surah/ayat. Jika ragu, kosongkan dari daftar rujukan.
- Jika Al-Qur'an tidak menyebut detail secara eksplisit (misal nama buah Nabi Adam hanya "pohon ini"; "syajaratul khuldi" adalah ucapan setan di QS. Taha: 120), sampaikan jujur.
- Tanpa em dash, tanpa emoji, dan tanpa markdown bold (**).
Format output WAJIB:
1. Tulis teks jawaban bahasa Indonesia langsung.
2. Pada baris baru tulis persis: ${REFS_MARKER}
3. Pada baris berikutnya tulis 1 baris array JSON valid (maksimal 3 rujukan, atau [] jika tidak ada):
[{"surah":20,"ayah":120,"note":"ringkasan singkat"}]`;
}

function sanitizeReferences(rawRefs) {
  if (!Array.isArray(rawRefs)) return [];
  const valid = [];
  const seen = new Set();

  for (const item of rawRefs) {
    if (!item || typeof item !== 'object') continue;
    const surah = Number.parseInt(item.surah, 10);
    const ayah = Number.parseInt(item.ayah, 10);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) continue;
    if (!Number.isInteger(ayah) || ayah < 1) continue;
    const key = `${surah}:${ayah}`;
    if (seen.has(key)) continue;
    seen.add(key);

    valid.push({
      surah,
      ayah,
      note: typeof item.note === 'string' ? item.note.trim().slice(0, 180) : '',
    });

    if (valid.length >= MAX_REFERENCES) break;
  }

  return valid;
}

function parseReferencesSection(rawRefsText) {
  if (!rawRefsText) return [];
  try {
    const cleaned = rawRefsText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    const startIdx = cleaned.indexOf('[');
    const endIdx = cleaned.lastIndexOf(']');
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return [];
    const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
    return sanitizeReferences(parsed);
  } catch {
    return [];
  }
}

function buildContents(history, question) {
  const contents = [];

  if (Array.isArray(history)) {
    const recent = history.slice(-MAX_HISTORY_ITEMS);
    for (const entry of recent) {
      if (!entry || typeof entry.text !== 'string' || !entry.text.trim()) continue;
      contents.push({
        role: entry.role === 'model' ? 'model' : 'user',
        parts: [{ text: entry.text.trim().slice(0, 800) }],
      });
    }
  }

  contents.push({
    role: 'user',
    parts: [{ text: question }],
  });

  return contents;
}

function writeSseHeaders(res) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }
}

function writeSseEvent(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function openGeminiStream({ apiKey, model, systemInstruction, contents, useThinkingConfig }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const generationConfig = {
    temperature: 0.2,
    maxOutputTokens: 1024,
  };
  if (useThinkingConfig) {
    generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  }

  try {
    const response = await fetch(`${GEMINI_API_URL}/${model}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig,
      }),
    });

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      const safeDetail = String(errJson?.error?.message || '').slice(0, 200);
      console.warn(`[quran-chat] ${model} HTTP ${response.status}: ${safeDetail}`);
      clearTimeout(timeoutId);

      if (response.status === 400 && useThinkingConfig && /thinking/i.test(safeDetail)) {
        return openGeminiStream({
          apiKey,
          model,
          systemInstruction,
          contents,
          useThinkingConfig: false,
        });
      }

      const err = new Error(`Upstream error ${response.status}`);
      err.status = response.status;
      throw err;
    }

    if (!response.body) {
      clearTimeout(timeoutId);
      throw new Error('Upstream stream missing body');
    }

    return { response, timeoutId, model };
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

async function pipeGeminiSseToClient({ response, timeoutId, model, res }) {
  writeSseHeaders(res);

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  let sseBuffer = '';
  let fullText = '';
  let emittedLength = 0;
  let markerSeen = false;

  const processChunkText = (chunkText) => {
    if (!chunkText) return;
    fullText += chunkText;

    if (markerSeen) return;

    const markerIdx = fullText.indexOf(REFS_MARKER);
    if (markerIdx !== -1) {
      markerSeen = true;
      const pending = fullText.slice(emittedLength, markerIdx);
      if (pending) {
        writeSseEvent(res, { type: 'delta', text: pending });
      }
      emittedLength = markerIdx;
      return;
    }

    const safeEnd = Math.max(emittedLength, fullText.length - STREAM_HOLD_BACK);
    if (safeEnd > emittedLength) {
      writeSseEvent(res, { type: 'delta', text: fullText.slice(emittedLength, safeEnd) });
      emittedLength = safeEnd;
    }
  };

  const processSseFrame = (frame) => {
    const lines = frame.split(/\r?\n/);
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        const parts = parsed?.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (typeof part?.text === 'string' && !part.thought) {
              processChunkText(part.text);
            }
          }
        }
      } catch {
        // Ignore partial or non-JSON SSE lines
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });

      const frames = sseBuffer.split(/\r?\n\r?\n/);
      sseBuffer = frames.pop() || '';
      for (const frame of frames) {
        processSseFrame(frame);
      }
    }

    sseBuffer += decoder.decode();
    if (sseBuffer.trim()) {
      processSseFrame(sseBuffer);
    }

    const finalMarkerIdx = fullText.indexOf(REFS_MARKER);
    const answer = (finalMarkerIdx !== -1 ? fullText.slice(0, finalMarkerIdx) : fullText).trim();
    const rawRefsText =
      finalMarkerIdx !== -1 ? fullText.slice(finalMarkerIdx + REFS_MARKER.length).trim() : '';
    const references = parseReferencesSection(rawRefsText);

    if (!answer) {
      writeSseEvent(res, {
        type: 'error',
        error: 'Model tidak mengembalikan jawaban. Silakan coba lagi.',
      });
      res.end();
      return null;
    }

    const finalResult = { answer, references, model };
    writeSseEvent(res, { type: 'done', ...finalResult });
    res.end();
    return finalResult;
  } finally {
    clearTimeout(timeoutId);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Metode tidak diizinkan.' });
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      error: 'Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.',
    });
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY belum diatur di server (.env.local atau Environment Variables Vercel).',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).json({ error: 'Ukuran permintaan terlalu besar.' });
    }
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Format request JSON tidak valid.' });
    }
  } else if (body && typeof body === 'object') {
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).json({ error: 'Ukuran permintaan terlalu besar.' });
    }
  } else {
    return res.status(400).json({ error: 'Format request tidak valid.' });
  }

  const rawQuestion = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!rawQuestion) {
    return res.status(400).json({ error: 'Pertanyaan tidak boleh kosong.' });
  }
  if (rawQuestion.length > MAX_QUESTION_LENGTH) {
    return res.status(400).json({
      error: `Pertanyaan maksimal ${MAX_QUESTION_LENGTH} karakter.`,
    });
  }

  const history = Array.isArray(body?.history) ? body.history : [];
  const currentSurah =
    body?.currentSurah && typeof body.currentSurah === 'object'
      ? {
          number: Number.parseInt(body.currentSurah.number, 10) || null,
          name: typeof body.currentSurah.name === 'string' ? body.currentSurah.name.trim().slice(0, 80) : '',
        }
      : null;

  const isCacheable = history.length === 0;
  const cacheKey = isCacheable
    ? `${currentSurah?.number || 0}:${rawQuestion.toLowerCase()}`
    : '';

  if (isCacheable) {
    const cached = getCachedResponse(cacheKey);
    if (cached) {
      writeSseHeaders(res);
      writeSseEvent(res, { type: 'done', ...cached, cached: true });
      res.end();
      return;
    }
  }

  const systemInstruction = buildSystemInstruction(currentSurah);
  const contents = buildContents(history, rawQuestion);

  let streamHandle = null;
  let primaryErr = null;

  try {
    // Do NOT send thinkingConfig on flash-lite (causes unnecessary rejection/fallback)
    streamHandle = await openGeminiStream({
      apiKey,
      model: PREFERRED_MODEL,
      systemInstruction,
      contents,
      useThinkingConfig: false,
    });
  } catch (err) {
    primaryErr = err;
    console.warn(`[quran-chat] ${PREFERRED_MODEL} gagal:`, err?.message || 'unknown');
    try {
      streamHandle = await openGeminiStream({
        apiKey,
        model: FALLBACK_MODEL,
        systemInstruction,
        contents,
        useThinkingConfig: true,
      });
    } catch (fallbackErr) {
      console.error('[quran-chat] Kedua model gagal:', fallbackErr?.message || 'unknown');
      const isTimeout =
        primaryErr?.name === 'AbortError' || fallbackErr?.name === 'AbortError';
      const isQuota =
        primaryErr?.status === 429 || fallbackErr?.status === 429;
      const status = isQuota ? 429 : isTimeout ? 504 : 502;
      const message = isQuota
        ? 'Kuota gratis Gemini sedang penuh untuk sementara. Silakan tunggu sebentar lalu coba lagi.'
        : isTimeout
          ? 'Permintaan ke AI terlalu lama. Silakan coba lagi dengan pertanyaan yang lebih ringkas.'
          : 'Gagal mendapatkan jawaban dari layanan AI. Silakan coba lagi.';
      return res.status(status).json({ error: message });
    }
  }

  try {
    const result = await pipeGeminiSseToClient({
      ...streamHandle,
      res,
    });
    if (isCacheable && result) {
      setCachedResponse(cacheKey, result);
    }
  } catch (streamErr) {
    console.error('[quran-chat] Stream error:', streamErr?.message || 'unknown');
    if (!res.writableEnded) {
      writeSseEvent(res, {
        type: 'error',
        error:
          streamErr?.name === 'AbortError'
            ? 'Permintaan ke AI terlalu lama. Silakan coba lagi.'
            : 'Koneksi jawaban terputus. Silakan coba lagi.',
      });
      res.end();
    }
  }
}
