/* ============================================================================
   Aplikasi Kesehatan — server/validation.js
   Validasi seluruh input di sisi server. Frontend hanya untuk pengalaman
   pengguna; keputusan akhir selalu di sini.
   ============================================================================ */

"use strict";

const { badRequest } = require("./http");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9._-]{2,31})$/;

function text(value, max) {
  return String(value === undefined || value === null ? "" : value).trim().slice(0, max);
}

function requireString(value, label, min, max) {
  const value2 = text(value, max);
  if (value2.length < min) {
    throw badRequest(label + " minimal " + min + " karakter.");
  }
  return value2;
}

function normalizeEmail(value) {
  const email = text(value, 160).toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest("Format email tidak valid.");
  return email;
}

function normalizeUsername(value) {
  const username = text(value, 32).toLowerCase();
  if (!USERNAME_RE.test(username)) {
    throw badRequest("Username 3–32 karakter, hanya huruf, angka, titik, garis bawah, atau strip.");
  }
  return username;
}

function normalizeFullName(value) {
  return requireString(value, "Nama lengkap", 2, 120);
}

function validatePassword(value, label) {
  const password = String(value === undefined || value === null ? "" : value);
  if (password.length < 6) throw badRequest((label || "Password") + " minimal 6 karakter.");
  if (password.length > 200) throw badRequest((label || "Password") + " maksimal 200 karakter.");
  return password;
}

function normalizeIdentifier(value) {
  const identifier = text(value, 160);
  if (identifier.length < 3) throw badRequest("Masukkan email atau username Anda.");
  return identifier;
}

function optionalString(value, max) {
  if (value === undefined || value === null) return null;
  const out = text(value, max);
  return out || null;
}

function parseBool(value) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return null;
}

function intInRange(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

module.exports = {
  text,
  requireString,
  normalizeEmail,
  normalizeUsername,
  normalizeFullName,
  validatePassword,
  normalizeIdentifier,
  optionalString,
  parseBool,
  intInRange,
};
