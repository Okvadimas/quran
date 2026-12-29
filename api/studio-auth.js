import crypto from 'node:crypto';

export const config = { maxDuration: 10 };

const MAX_BODY_BYTES = 1024;
const MAX_PASSWORD_LENGTH = 128;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 5;

const failedAttemptsStore = new Map();

function getClientIp(req) {
  const headers = req.headers || {};
  const vercelForwarded = headers['x-vercel-forwarded-for'];
  if (typeof vercelForwarded === 'string' && vercelForwarded.trim()) {
    return vercelForwarded.split(',')[0].trim();
  }
  const realIp = headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  const forwarded = headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getRecentFailures(ip, now = Date.now()) {
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (failedAttemptsStore.size > 500) {
    for (const [key, timestamps] of failedAttemptsStore.entries()) {
      const fresh = timestamps.filter((t) => t > windowStart);
      if (fresh.length === 0) failedAttemptsStore.delete(key);
      else failedAttemptsStore.set(key, fresh);
    }
  }

  const timestamps = (failedAttemptsStore.get(ip) || []).filter((t) => t > windowStart);
  if (timestamps.length === 0) {
    failedAttemptsStore.delete(ip);
  } else {
    failedAttemptsStore.set(ip, timestamps);
  }
  return timestamps;
}

function recordFailure(ip) {
  const now = Date.now();
  const timestamps = getRecentFailures(ip, now);
  timestamps.push(now);
  failedAttemptsStore.set(ip, timestamps);
}

function clearFailures(ip) {
  failedAttemptsStore.delete(ip);
}

function safeEqualPassword(input, expected) {
  const inputDigest = crypto.createHash('sha256').update(input, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(inputDigest, expectedDigest);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Metode tidak diizinkan.' });
  }

  const expected = process.env.STUDIO_PASSWORD;
  if (typeof expected !== 'string' || expected.length === 0) {
    return res
      .status(503)
      .json({ ok: false, error: 'Akses Studio belum dikonfigurasi di server.' });
  }

  const clientIp = getClientIp(req);
  const recentFailures = getRecentFailures(clientIp);
  if (recentFailures.length >= RATE_LIMIT_MAX_FAILURES) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({
      ok: false,
      error: 'Terlalu banyak percobaan gagal. Tunggu 1 menit lalu coba lagi.',
    });
  }

  let body = null;
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      return res.status(413).json({ ok: false, error: 'Ukuran permintaan terlalu besar.' });
    }
    try {
      body = req.body ? JSON.parse(req.body) : {};
    } catch {
      return res.status(400).json({ ok: false, error: 'Format permintaan tidak valid.' });
    }
  } else if (req.body && typeof req.body === 'object') {
    try {
      const serialized = JSON.stringify(req.body);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
        return res.status(413).json({ ok: false, error: 'Ukuran permintaan terlalu besar.' });
      }
      body = req.body;
    } catch {
      return res.status(400).json({ ok: false, error: 'Format permintaan tidak valid.' });
    }
  } else {
    body = {};
  }

  const password = typeof body?.password === 'string' ? body.password : '';
  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({ ok: false, error: 'Masukkan sandi terlebih dahulu.' });
  }

  if (!safeEqualPassword(password, expected)) {
    recordFailure(clientIp);
    return res.status(401).json({ ok: false, error: 'Sandi tidak sesuai. Silakan coba lagi.' });
  }

  clearFailures(clientIp);
  return res.status(200).json({ ok: true });
}
