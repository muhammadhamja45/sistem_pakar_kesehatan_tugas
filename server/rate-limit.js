/* ============================================================================
   Aplikasi Kesehatan — server/rate-limit.js
   Rate limiter in-memory dengan jendela geser. Dipakai untuk login, registrasi,
   permintaan reset password, dan endpoint yang sensitif.
   ============================================================================ */

"use strict";

const buckets = new Map();

function prune(now) {
  if (buckets.size < 5000) return;
  buckets.forEach((entry, key) => {
    if (entry.resetAt <= now) buckets.delete(key);
  });
}

function hit(key, limit, windowMs) {
  const now = Date.now();
  prune(now);
  let entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count += 1;
  return {
    count: entry.count,
    limit,
    remaining: Math.max(0, limit - entry.count),
    retryAfterMs: entry.resetAt - now,
    blocked: entry.count > limit,
  };
}

function peek(key) {
  const entry = buckets.get(key);
  if (!entry) return null;
  if (entry.resetAt <= Date.now()) {
    buckets.delete(key);
    return null;
  }
  return { count: entry.count, retryAfterMs: entry.resetAt - Date.now() };
}

function reset(key) {
  buckets.delete(key);
}

module.exports = { hit, peek, reset };
