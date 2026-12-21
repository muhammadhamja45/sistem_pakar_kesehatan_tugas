/* ============================================================================
   Aplikasi Kesehatan — server/session.js
   Sesi berbasis cookie HttpOnly. Token acak 256-bit disimpan sebagai hash
   SHA-256 di tabel auth_sessions; cookie hanya berisi token mentah.
   Setiap sesi punya token CSRF sendiri yang wajib dikirim pada permintaan
   yang mengubah data (header X-CSRF-Token).
   ============================================================================ */

"use strict";

const crypto = require("crypto");
const config = require("./config");
const db = require("./db");
const { unauthorized, forbidden, setCookie, clearCookie, isSecureRequest, parseCookies, clientIp, userAgent } = require("./http");

function randomToken(bytes) {
  return crypto.randomBytes(bytes || 32).toString("base64url");
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

function cookieOptions(req) {
  return {
    path: "/",
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: "Lax",
    maxAge: config.SESSION_TTL_HOURS * 3600,
  };
}

async function cleanupExpiredSessions() {
  try {
    await db.query(
      "delete from public.auth_sessions where expires_at < now() - interval '1 day' or (revoked_at is not null and revoked_at < now() - interval '7 days')"
    );
  } catch (err) {
    console.warn("[session] pembersihan sesi gagal:", err.message);
  }
}

async function createSession(userId, req, res) {
  const token = randomToken(32);
  const csrfToken = randomToken(32);
  const expiresAt = new Date(Date.now() + config.SESSION_TTL_HOURS * 3600 * 1000);

  const row = await db.one(
    `insert into public.auth_sessions (user_id, token_hash, csrf_token, ip_address, user_agent, expires_at)
     values ($1, $2, $3, $4, $5, $6)
     returning id, expires_at`,
    [userId, sha256(token), csrfToken, clientIp(req), userAgent(req), expiresAt]
  );

  setCookie(res, config.SESSION_COOKIE, token, cookieOptions(req));

  if (Math.random() < 0.05) cleanupExpiredSessions();

  return { id: row.id, csrfToken, expiresAt: row.expires_at };
}

async function loadSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[config.SESSION_COOKIE];
  if (!token) return null;

  const row = await db.one(
    `select s.id           as session_id,
            s.csrf_token,
            s.expires_at,
            s.last_seen_at,
            u.id,
            u.full_name,
            u.username,
            u.email,
            u.role,
            u.is_active,
            u.created_at,
            u.updated_at,
            u.last_login
     from public.auth_sessions s
     join public.users u on u.id = s.user_id
     where s.token_hash = $1
       and s.revoked_at is null`,
    [sha256(token)]
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  if (!row.is_active) return null;

  const lastSeen = new Date(row.last_seen_at).getTime();
  if (Date.now() - lastSeen > 5 * 60 * 1000) {
    db.query("update public.auth_sessions set last_seen_at = now() where id = $1", [row.session_id]).catch(() => {});
  }

  return {
    id: row.session_id,
    csrfToken: row.csrf_token,
    expiresAt: row.expires_at,
    user: {
      id: row.id,
      full_name: row.full_name,
      username: row.username,
      email: row.email,
      role: row.role,
      is_active: row.is_active,
      created_at: row.created_at,
      updated_at: row.updated_at,
      last_login: row.last_login,
    },
  };
}

function assertCsrf(req, session) {
  const header = req.headers["x-csrf-token"];
  if (!header) throw forbidden("Token CSRF tidak ditemukan. Muat ulang halaman lalu coba lagi.");
  if (!safeEqual(header, session.csrfToken)) {
    throw forbidden("Token CSRF tidak valid. Muat ulang halaman lalu coba lagi.");
  }
}

async function requireAuth(req, res, options) {
  const session = await loadSession(req);
  if (!session) throw unauthorized();
  const method = req.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && !(options && options.skipCsrf)) {
    assertCsrf(req, session);
  }
  return session;
}

async function requireAdmin(req, res, options) {
  const session = await requireAuth(req, res, options);
  if (session.user.role !== "admin") throw forbidden("Halaman ini hanya untuk admin.");
  return session;
}

async function revokeSession(sessionId) {
  await db.query("update public.auth_sessions set revoked_at = now() where id = $1 and revoked_at is null", [sessionId]);
}

async function revokeAllSessions(userId, exceptSessionId) {
  await db.query(
    `update public.auth_sessions
     set revoked_at = now()
     where user_id = $1 and revoked_at is null and ($2::uuid is null or id <> $2::uuid)`,
    [userId, exceptSessionId || null]
  );
}

function clearSessionCookie(req, res) {
  clearCookie(res, config.SESSION_COOKIE, {
    path: "/",
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: "Lax",
  });
}

module.exports = {
  createSession,
  loadSession,
  requireAuth,
  requireAdmin,
  revokeSession,
  revokeAllSessions,
  clearSessionCookie,
  assertCsrf,
  sha256,
  randomToken,
  safeEqual,
  cleanupExpiredSessions,
};
