import { SURAHS } from '../data/surahs';

const MAX_HISTORY_ITEMS = 6;
const MAX_REFERENCES = 5;
const CLIENT_CACHE_MAX_ENTRIES = 50;

const clientCache = new Map();

function getClientCached(key) {
  return clientCache.get(key) || null;
}

function setClientCached(key, value) {
  if (clientCache.size >= CLIENT_CACHE_MAX_ENTRIES) {
    const oldestKey = clientCache.keys().next().value;
    if (oldestKey !== undefined) clientCache.delete(oldestKey);
  }
  clientCache.set(key, value);
}

export function validateReferences(rawRefs) {
  if (!Array.isArray(rawRefs)) return [];
  const valid = [];
  const seen = new Set();

  for (const item of rawRefs) {
    if (!item || typeof item !== 'object') continue;
    const surahNum = Number.parseInt(item.surah, 10);
    const ayahNum = Number.parseInt(item.ayah, 10);
    if (!Number.isInteger(surahNum) || surahNum < 1 || surahNum > 114) continue;

    const surahObj = SURAHS.find((s) => s.number === surahNum);
    if (!surahObj) continue;
    if (!Number.isInteger(ayahNum) || ayahNum < 1 || ayahNum > surahObj.numberOfAyahs) continue;

    const key = `${surahNum}:${ayahNum}`;
    if (seen.has(key)) continue;
    seen.add(key);

    valid.push({
      surah: surahNum,
      ayah: ayahNum,
      surahName: surahObj.englishName,
      note: typeof item.note === 'string' ? item.note.trim().slice(0, 180) : '',
    });

    if (valid.length >= MAX_REFERENCES) break;
  }

  return valid;
}

export async function askQuranAssistant({
  question,
  history = [],
  currentSurah = null,
  onDelta,
}) {
  const trimmed = (question || '').trim();
  if (!trimmed) {
    throw new Error('Pertanyaan tidak boleh kosong.');
  }

  const recentHistory = Array.isArray(history) ? history.slice(-MAX_HISTORY_ITEMS) : [];
  const isCacheable = recentHistory.length === 0;
  const cacheKey = isCacheable
    ? `${currentSurah?.number || 0}:${trimmed.toLowerCase()}`
    : '';

  if (isCacheable) {
    const cached = getClientCached(cacheKey);
    if (cached) return cached;
  }

  let response;
  try {
    response = await fetch('/api/quran-chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({
        question: trimmed,
        history: recentHistory,
        currentSurah,
      }),
    });
  } catch {
    throw new Error('Gagal terhubung ke server chat. Periksa koneksi internet Anda.');
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Gagal mendapatkan jawaban. Silakan coba lagi.');
  }

  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('text/event-stream') && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let streamedAnswer = '';
    let finalResult = null;

    const handleFrame = (frame) => {
      const lines = frame.split(/\r?\n/);
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr) continue;

        let payload;
        try {
          payload = JSON.parse(dataStr);
        } catch {
          continue;
        }

        if (payload.type === 'delta' && typeof payload.text === 'string') {
          streamedAnswer += payload.text;
          if (typeof onDelta === 'function') {
            onDelta(payload.text);
          }
        } else if (payload.type === 'done') {
          finalResult = {
            answer: typeof payload.answer === 'string' ? payload.answer.trim() : streamedAnswer.trim(),
            references: validateReferences(payload.references),
            model: payload.model || '',
          };
        } else if (payload.type === 'error') {
          throw new Error(payload.error || 'Gagal mendapatkan jawaban. Silakan coba lagi.');
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() || '';
      for (const frame of frames) {
        handleFrame(frame);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      handleFrame(buffer);
    }

    const result = finalResult || {
      answer: streamedAnswer.trim(),
      references: [],
      model: '',
    };

    if (!result.answer) {
      throw new Error('Tidak ada jawaban yang diterima. Silakan coba lagi.');
    }

    if (isCacheable) {
      setClientCached(cacheKey, result);
    }
    return result;
  }

  // Fallback for standard JSON responses
  const data = await response.json().catch(() => ({}));
  const result = {
    answer: typeof data.answer === 'string' ? data.answer.trim() : '',
    references: validateReferences(data.references),
    model: data.model || '',
  };

  if (isCacheable && result.answer) {
    setClientCached(cacheKey, result);
  }

  return result;
}
