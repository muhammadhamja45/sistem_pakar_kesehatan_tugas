/* ============================================================================
   Aplikasi Kesehatan — server/auth-service.js
   Logika autentikasi mandiri: registrasi, login (email/username), logout,
   perubahan password, lupa/reset password.
   Password di-hash dengan bcrypt (bcryptjs). Tidak ada plaintext yang disimpan
   atau dikirim kembali ke frontend.
   ============================================================================ */

"use strict";

const bcrypt = require("bcryptjs");
const config = require("./config");
const db = require("./db");
const { HttpError, badRequest, unauthorized, forbidden, conflict, notFound, clientIp, absoluteUrl } = require("./http");
const { logActivity, countRecentFailures } = require("./activity");
const { createSession, revokeAllSessions, clearSessionCookie, randomToken, sha256 } = require("./session");
const {
  normalizeEmail,
  normalizeUsername,
  normalizeFullName,
  validatePassword,
  normalizeIdentifier,
  optionalString,
} = require("./validation");
const mailer = require("./mailer");
const rateLimit = require("./rate-limit");

const PUBLIC_USER_COLUMNS =
  "id, full_name, username, email, role, is_active, created_at, updated_at, last_login";

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    username: row.username,
    email: row.email,
    role: row.role,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
    last_login: row.last_login,
  };
}

function isUniqueViolation(err) {
  return err && err.code === "23505";
}

function uniqueMessage(err) {
  const constraint = String((err && err.constraint) || "");
  if (constraint.indexOf("username") !== -1) return "Username sudah digunakan. Pilih username lain.";
  if (constraint.indexOf("email") !== -1) return "Email sudah terdaftar. Silakan masuk.";
  return "Data dengan nilai unik tersebut sudah ada.";
}

function loginThrottle(identifier, ip) {
  const windowMs = config.LOGIN_WINDOW_MINUTES * 60 * 1000;
  const byIp = rateLimit.hit("login:ip:" + ip, 30, windowMs);
  const byId = rateLimit.hit("login:id:" + String(identifier).toLowerCase(), 12, windowMs);
  if (byIp.blocked || byId.blocked) {
    const retry = Math.max(byIp.retryAfterMs, byId.retryAfterMs);
    throw new HttpError(
      429,
      "Terlalu banyak percobaan masuk. Coba lagi dalam " + Math.max(1, Math.ceil(retry / 60000)) + " menit.",
      "rate_limited"
    );
  }
}

async function findUserByIdentifier(identifier) {
  return db.one(
    `select ${PUBLIC_USER_COLUMNS}, password_hash
     from public.users
     where lower(email) = lower($1) or lower(username) = lower($1)
     limit 1`,
    [identifier]
  );
}

async function register(payload, req, res) {
  const fullName = normalizeFullName(payload.full_name);
  const username = normalizeUsername(payload.username);
  const email = normalizeEmail(payload.email);
  const password = validatePassword(payload.password);

  const ip = clientIp(req);
  const bucket = rateLimit.hit("register:" + ip, 10, 60 * 60 * 1000);
  if (bucket.blocked) throw new HttpError(429, "Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.", "rate_limited");

  const existing = await db.one(
    "select id, lower(username) as username, lower(email) as email from public.users where lower(email) = $1 or lower(username) = $2 limit 1",
    [email, username]
  );
  if (existing) {
    if (existing.email === email) throw conflict("Email sudah terdaftar. Silakan masuk.");
    throw conflict("Username sudah digunakan. Pilih username lain.");
  }

  const passwordHash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);

  let user;
  try {
    user = await db.tx(async (client) => {
      await client.query("select pg_advisory_xact_lock(918273645)");

      const adminExists = await client.query("select 1 from public.users where role = 'admin' limit 1");
      const role = adminExists.rowCount ? "user" : "admin";

      const inserted = await client.query(
        `insert into public.users (full_name, username, email, password_hash, role)
         values ($1, $2, $3, $4, $5)
         returning ${PUBLIC_USER_COLUMNS}`,
        [fullName, username, email, passwordHash, role]
      );
      const row = inserted.rows[0];

      await client.query(
        `insert into public.user_preferences (user_id) values ($1) on conflict (user_id) do nothing`,
        [row.id]
      );
      return row;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict(uniqueMessage(err));
    throw err;
  }

  const session = await createSession(user.id, req, res);

  await logActivity({
    userId: user.id,
    type: "register",
    description: "Akun baru dibuat" + (user.role === "admin" ? " sebagai admin pertama" : ""),
    req,
    pageUrl: "/register.html",
    metadata: { username: user.username, email: user.email },
  });

  return { user: publicUser(user), csrfToken: session.csrfToken, session: { expires_at: session.expiresAt } };
}

async function login(payload, req, res) {
  const identifier = normalizeIdentifier(payload.identifier);
  const password = String(payload.password || "");
  const ip = clientIp(req);

  loginThrottle(identifier, ip);

  const failures = await countRecentFailures(identifier, "", config.LOGIN_WINDOW_MINUTES);
  if (failures >= config.LOGIN_MAX_ATTEMPTS) {
    throw new HttpError(
      429,
      "Akun ini terkunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam " + config.LOGIN_WINDOW_MINUTES + " menit.",
      "too_many_attempts"
    );
  }

  const user = await findUserByIdentifier(identifier);
  const genericError = new HttpError(401, "Email/username atau password salah.", "invalid_credentials");

  if (!user) {
    await logActivity({
      userId: null,
      type: "login_failed",
      description: "Login gagal — akun tidak ditemukan",
      req,
      pageUrl: "/login.html",
      metadata: { identifier: String(identifier).toLowerCase() },
    });
    throw genericError;
  }

  if (!user.is_active) {
    await logActivity({
      userId: user.id,
      type: "login_blocked",
      description: "Login ditolak — akun nonaktif",
      req,
      pageUrl: "/login.html",
      metadata: { identifier: String(identifier).toLowerCase() },
    });
    throw forbidden("Akun Anda dinonaktifkan. Hubungi admin untuk mengaktifkan kembali.");
  }

  if (!user.password_hash || user.password_hash === "!") {
    await logActivity({
      userId: user.id,
      type: "login_failed",
      description: "Login gagal — akun belum memiliki password",
      req,
      pageUrl: "/login.html",
      metadata: { identifier: String(identifier).toLowerCase() },
    });
    throw unauthorized("Akun ini belum memiliki password. Gunakan fitur lupa password atau minta admin membuat tautan reset.");
  }

  const matches = await bcrypt.compare(password, user.password_hash);
  if (!matches) {
    await logActivity({
      userId: user.id,
      type: "login_failed",
      description: "Login gagal — password salah",
      req,
      pageUrl: "/login.html",
      metadata: { identifier: String(identifier).toLowerCase() },
    });
    throw genericError;
  }

  if (bcrypt.getRounds(user.password_hash) < config.BCRYPT_ROUNDS) {
    const rehashed = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
    await db.query("update public.users set password_hash = $1 where id = $2", [rehashed, user.id]);
  }

  const updated = await db.one(
    `update public.users set last_login = now() where id = $1 returning ${PUBLIC_USER_COLUMNS}`,
    [user.id]
  );

  const session = await createSession(user.id, req, res);

  await logActivity({
    userId: user.id,
    type: "login_success",
    description: "Login berhasil",
    req,
    pageUrl: "/login.html",
    metadata: { identifier: String(identifier).toLowerCase() },
  });

  return { user: publicUser(updated), csrfToken: session.csrfToken, session: { expires_at: session.expiresAt } };
}

async function logout(session, req, res, allDevices) {
  await logActivity({
    userId: session.user.id,
    type: "logout",
    description: allDevices ? "Keluar dari semua perangkat" : "Keluar dari perangkat ini",
    req,
    pageUrl: "/settings.html",
  });

  if (allDevices) {
    await revokeAllSessions(session.user.id, null);
  } else {
    await db.query("update public.auth_sessions set revoked_at = now() where id = $1", [session.id]);
  }

  clearSessionCookie(req, res);
  return { ok: true };
}

async function changePassword(session, payload, req) {
  const currentPassword = String(payload.current_password || "");
  const newPassword = validatePassword(payload.new_password, "Password baru");

  const row = await db.one("select password_hash from public.users where id = $1", [session.user.id]);
  if (!row) throw unauthorized();

  if (!row.password_hash || row.password_hash === "!") {
    throw badRequest("Akun belum memiliki password. Gunakan fitur lupa password.");
  }

  const matches = await bcrypt.compare(currentPassword, row.password_hash);
  if (!matches) {
    await logActivity({
      userId: session.user.id,
      type: "password_change_failed",
      description: "Perubahan password gagal — password saat ini salah",
      req,
      pageUrl: "/profile.html",
    });
    throw badRequest("Password saat ini salah.");
  }

  const sameAsOld = await bcrypt.compare(newPassword, row.password_hash);
  if (sameAsOld) throw badRequest("Password baru harus berbeda dari password saat ini.");

  const passwordHash = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
  await db.query("update public.users set password_hash = $1, updated_at = now() where id = $2", [
    passwordHash,
    session.user.id,
  ]);

  await revokeAllSessions(session.user.id, session.id);

  await logActivity({
    userId: session.user.id,
    type: "password_change",
    description: "Password berhasil diperbarui",
    req,
    pageUrl: "/profile.html",
  });

  return { ok: true };
}

async function updateProfile(session, payload, req) {
  const patch = {};
  if (payload.full_name !== undefined) patch.full_name = normalizeFullName(payload.full_name);
  if (payload.username !== undefined) patch.username = normalizeUsername(payload.username);

  if (!Object.keys(patch).length) throw badRequest("Tidak ada perubahan yang dikirim.");

  if (patch.username) {
    const taken = await db.one(
      "select id from public.users where lower(username) = $1 and id <> $2",
      [patch.username, session.user.id]
    );
    if (taken) throw conflict("Username sudah digunakan. Pilih username lain.");
  }

  const sets = [];
  const values = [];
  let index = 1;
  Object.keys(patch).forEach((key) => {
    sets.push(key + " = $" + index++);
    values.push(patch[key]);
  });
  values.push(session.user.id);

  let row;
  try {
    row = await db.one(
      "update public.users set " + sets.join(", ") + ", updated_at = now() where id = $" + index + " returning " + PUBLIC_USER_COLUMNS,
      values
    );
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict(uniqueMessage(err));
    throw err;
  }

  await logActivity({
    userId: session.user.id,
    type: "profile_update",
    description: "Profil diperbarui" + (patch.username ? " (username: " + patch.username + ")" : ""),
    req,
    pageUrl: "/profile.html",
    metadata: patch,
  });

  return publicUser(row);
}

async function createResetRecord(userId, ip) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + config.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

  await db.tx(async (client) => {
    await client.query("update public.password_resets set used_at = now() where user_id = $1 and used_at is null", [userId]);
    await client.query(
      "insert into public.password_resets (user_id, token_hash, requested_ip, expires_at) values ($1, $2, $3, $4)",
      [userId, sha256(token), ip || null, expiresAt]
    );
  });

  return { token: token, expiresAt: expiresAt };
}

async function requestPasswordReset(payload, req) {
  const ip = clientIp(req);
  const bucket = rateLimit.hit("reset:" + ip, 5, 60 * 60 * 1000);
  if (bucket.blocked) {
    throw new HttpError(429, "Terlalu banyak permintaan reset password. Coba lagi nanti.", "rate_limited");
  }

  let email;
  try {
    email = normalizeEmail(payload.email);
  } catch (_) {
    return { ok: true, message: "Jika email terdaftar, tautan reset sudah dibuat." };
  }

  const user = await db.one(
    "select id, full_name, email, is_active from public.users where lower(email) = $1 limit 1",
    [email]
  );

  const generic = {
    ok: true,
    message: "Jika email terdaftar, tautan pengaturan ulang password akan dikirim ke email tersebut.",
    email_configured: config.smtpEnabled,
  };

  if (!user || !user.is_active) {
    await logActivity({
      userId: user ? user.id : null,
      type: "password_reset_request",
      description: "Permintaan reset password untuk akun tidak ditemukan/nonaktif",
      req,
      pageUrl: "/forgot-password.html",
      metadata: { email: email },
    });
    return generic;
  }

  const reset = await createResetRecord(user.id, ip);
  const resetUrl = absoluteUrl(req, "/reset-password.html?token=" + encodeURIComponent(reset.token));

  let emailResult = { sent: false };
  try {
    emailResult = await mailer.sendPasswordResetEmail(user.email, user.full_name, resetUrl);
  } catch (err) {
    console.warn("[auth] gagal mengirim email reset:", err.message);
  }

  await logActivity({
    userId: user.id,
    type: "password_reset_request",
    description: emailResult.sent
      ? "Permintaan reset password — email terkirim"
      : "Permintaan reset password — email belum dikonfigurasi, tautan dibuat admin",
    req,
    pageUrl: "/forgot-password.html",
    metadata: { email: email, email_sent: Boolean(emailResult.sent) },
  });

  if (!emailResult.sent) {
    console.warn(
      "[auth] SMTP belum dikonfigurasi. Tautan reset untuk " + user.email + " dibuat dan dapat dilihat admin di Admin Panel -> Pengguna."
    );
  }

  return generic;
}

async function resetPassword(payload, req) {
  const token = String(payload.token || "").trim();
  const password = validatePassword(payload.password, "Password baru");
  if (token.length < 20) throw badRequest("Tautan reset tidak valid.");

  const result = await db.tx(async (client) => {
    const found = await client.query(
      `select r.id, r.user_id, u.email, u.is_active
       from public.password_resets r
       join public.users u on u.id = r.user_id
       where r.token_hash = $1 and r.used_at is null and r.expires_at > now()
       for update of r`,
      [sha256(token)]
    );
    const row = found.rows[0];
    if (!row) return null;
    if (!row.is_active) throw forbidden("Akun Anda dinonaktifkan. Hubungi admin.");

    const passwordHash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
    await client.query("update public.users set password_hash = $1, updated_at = now() where id = $2", [
      passwordHash,
      row.user_id,
    ]);
    await client.query("update public.password_resets set used_at = now() where id = $1", [row.id]);
    await client.query(
      "update public.auth_sessions set revoked_at = now() where user_id = $1 and revoked_at is null",
      [row.user_id]
    );
    return row;
  });

  if (!result) throw badRequest("Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru.");

  await logActivity({
    userId: result.user_id,
    type: "password_reset",
    description: "Password diatur ulang melalui tautan reset",
    req,
    pageUrl: "/reset-password.html",
  });

  return { ok: true, email: result.email };
}

async function adminCreateResetLink(adminSession, userId, req) {
  const user = await db.one("select id, email, full_name, is_active from public.users where id = $1", [userId]);
  if (!user) throw notFound("Pengguna tidak ditemukan.");
  if (!user.is_active) throw badRequest("Pengguna nonaktif. Aktifkan akun terlebih dahulu.");

  const reset = await createResetRecord(user.id, clientIp(req));
  const resetUrl = absoluteUrl(req, "/reset-password.html?token=" + encodeURIComponent(reset.token));

  await logActivity({
    userId: user.id,
    type: "password_reset_link_created",
    description: "Admin membuat tautan reset password untuk pengguna ini",
    req,
    pageUrl: "/admin.html",
    metadata: { admin_id: adminSession.user.id },
  });

  return {
    reset_url: resetUrl,
    expires_at: reset.expiresAt,
    email: user.email,
    email_configured: config.smtpEnabled,
  };
}

module.exports = {
  register,
  login,
  logout,
  changePassword,
  updateProfile,
  requestPasswordReset,
  resetPassword,
  adminCreateResetLink,
  publicUser,
  PUBLIC_USER_COLUMNS,
  findUserByIdentifier,
  optionalString,
};
