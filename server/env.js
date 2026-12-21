/* ============================================================================
   Aplikasi Kesehatan — server/env.js
   Memuat variabel dari berkas .env di root proyek (tanpa dependensi tambahan).
   Variabel lingkungan yang sudah ada tidak ditimpa.
   ============================================================================ */

"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

function parseEnvFile(text) {
  const values = {};
  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const eq = trimmed.indexOf("=");
    if (eq === -1) return;
    const key = trimmed.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) values[key] = value;
  });
  return values;
}

function loadEnv() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return {};
  const values = parseEnvFile(fs.readFileSync(file, "utf8"));
  Object.keys(values).forEach((key) => {
    if (process.env[key] === undefined) process.env[key] = values[key];
  });
  return values;
}

module.exports = { ROOT, loadEnv };
