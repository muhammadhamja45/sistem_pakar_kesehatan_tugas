/* ============================================================================
   Aplikasi Kesehatan — server/config.js
   Konfigurasi backend: koneksi PostgreSQL, cookie sesi, rate limit, AI, SMTP.
   ============================================================================ */

"use strict";

const { ROOT, loadEnv } = require("./env");

loadEnv();

function bool(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  return /^(1|true|yes|on)$/i.test(String(value));
}

function int(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const env = process.env;

const config = {
  ROOT,
  PORT: int(env.PORT, 4173),
  HOST: env.HOST || "0.0.0.0",
  NODE_ENV: env.NODE_ENV || "development",
  PUBLIC_BASE_URL: (env.PUBLIC_BASE_URL || "").replace(/\/+$/, ""),

  DATABASE_URL: env.DATABASE_URL || "",
  DATABASE_SSL: env.DATABASE_SSL,
  DATABASE_POOL_MAX: int(env.DATABASE_POOL_MAX, 10),

  SESSION_COOKIE: env.SESSION_COOKIE_NAME || "Aplikasi Kesehatan_session",
  SESSION_TTL_HOURS: int(env.SESSION_TTL_HOURS, 24 * 7),
  SESSION_COOKIE_SECURE: env.SESSION_COOKIE_SECURE,
  BCRYPT_ROUNDS: int(env.BCRYPT_ROUNDS, 12),

  LOGIN_MAX_ATTEMPTS: int(env.LOGIN_MAX_ATTEMPTS, 5),
  LOGIN_WINDOW_MINUTES: int(env.LOGIN_WINDOW_MINUTES, 15),
  PASSWORD_RESET_TTL_MINUTES: int(env.PASSWORD_RESET_TTL_MINUTES, 60),

  TRUST_PROXY: bool(env.TRUST_PROXY, true),

  AI: {
    GEMINI_API_KEY: env.GEMINI_API_KEY || "",
    GEMINI_MODEL: env.GEMINI_MODEL || "gemini-flash-latest",
    GEMINI_FALLBACK_MODELS: (env.GEMINI_FALLBACK_MODELS || "gemini-3.6-flash,gemini-3.1-flash-lite")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean),
    DEEPSEEK_API_KEY: env.DEEPSEEK_API_KEY || "",
    DEEPSEEK_MODEL: env.DEEPSEEK_MODEL || "deepseek-chat",
    RATE_LIMIT_PER_HOUR: int(env.AI_RATE_LIMIT_PER_HOUR, 30),
    TIMEOUT_MS: int(env.AI_TIMEOUT_MS, 55000),
  },

  SMTP: {
    host: env.SMTP_HOST || "",
    port: int(env.SMTP_PORT, 587),
    secure: bool(env.SMTP_SECURE, false),
    user: env.SMTP_USER || "",
    pass: env.SMTP_PASS || "",
    from: env.SMTP_FROM || env.SMTP_USER || "",
  },
};

config.smtpEnabled = Boolean(config.SMTP.host && config.SMTP.from);

module.exports = config;
