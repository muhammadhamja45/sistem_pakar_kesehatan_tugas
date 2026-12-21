/* ============================================================================
   Aplikasi Kesehatan — server/db.js
   Pool PostgreSQL (Supabase Postgres) + helper query/transaction.
   Semua query memakai parameter binding ($1, $2, ...) untuk mencegah
   SQL Injection. Identitas tabel/kolom selalu berasal dari whitelist.
   ============================================================================ */

"use strict";

const { Pool, Client, types } = require("pg");
const config = require("./config");

// numeric/int8 dikembalikan sebagai number agar sama dengan perilaku supabase-js
types.setTypeParser(1700, (value) => (value === null ? null : Number.parseFloat(value)));
types.setTypeParser(20, (value) => (value === null ? null : Number(value)));

let pool = null;

function needsSSL(url) {
  if (config.DATABASE_SSL !== undefined && config.DATABASE_SSL !== "") {
    return /^(1|true|yes|on)$/i.test(config.DATABASE_SSL);
  }
  if (/sslmode=(require|verify-ca|verify-full)/i.test(url)) return true;
  if (/sslmode=disable/i.test(url)) return false;
  return !/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
}

function getPool() {
  if (pool) return pool;
  if (!config.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi connection string PostgreSQL/Supabase."
    );
  }
  pool = new Pool({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_POOL_MAX,
    ssl: needsSSL(config.DATABASE_URL) ? { rejectUnauthorized: false } : false,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
  pool.on("error", (err) => {
    console.error("[db] koneksi idle bermasalah:", err.message);
  });
  return pool;
}

async function query(text, params) {
  return getPool().query(text, params);
}

async function one(text, params) {
  const result = await query(text, params);
  return result.rows[0] || null;
}

async function many(text, params) {
  const result = await query(text, params);
  return result.rows;
}

async function tx(fn) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {
      /* ignore */
    }
    throw err;
  } finally {
    client.release();
  }
}

async function close() {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end().catch(() => {});
  }
}

function createClient() {
  if (!config.DATABASE_URL) throw new Error("DATABASE_URL belum diatur.");
  return new Client({
    connectionString: config.DATABASE_URL,
    ssl: needsSSL(config.DATABASE_URL) ? { rejectUnauthorized: false } : false,
  });
}

module.exports = { getPool, query, one, many, tx, close, createClient };
