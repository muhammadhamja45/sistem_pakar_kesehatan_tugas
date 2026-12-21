/* ============================================================================
   Aplikasi Kesehatan — server/index.js
   Server aplikasi: menyajikan berkas statis + REST API autentikasi mandiri
   (session cookie HttpOnly, CSRF, rate limit, RBAC) + SSE realtime.
   Jalankan: node server/index.js   (atau: node tools/serve.js)
   ============================================================================ */

"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

const config = require("./config");
const db = require("./db");
const router = require("./router");
const sse = require("./sse");
const { HttpError, notFound, sendJson, readJson, assertSameOrigin } = require("./http");

require("./routes/auth");
require("./routes/data");
require("./routes/admin");
require("./routes/kb");
require("./routes/ai");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".csv": "text/csv; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const BLOCKED_PREFIXES = ["/server", "/node_modules", "/.git", "/.commandcode", "/supabase/.temp"];
const BLOCKED_EXACT = new Set(["/.env", "/package-lock.json", "/.gitignore", "/server/index.js"]);

function securityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
}

function handleError(res, err) {
  if (res.headersSent) {
    try {
      res.end();
    } catch (_) {
      /* ignore */
    }
    return;
  }

  if (err instanceof HttpError) {
    sendJson(res, err.status, { error: err.message, code: err.code || undefined });
    return;
  }

  if (err && err.code === "23505") {
    sendJson(res, 409, { error: "Data dengan nilai unik tersebut sudah ada.", code: "conflict" });
    return;
  }
  if (err && err.code === "23503") {
    sendJson(res, 400, { error: "Data terkait tidak ditemukan atau masih dipakai.", code: "foreign_key" });
    return;
  }
  if (err && err.code === "22P02") {
    sendJson(res, 400, { error: "Format data tidak valid.", code: "bad_request" });
    return;
  }
  if (err && /DATABASE_URL belum diatur/.test(err.message || "")) {
    sendJson(res, 500, { error: err.message, code: "database_not_configured" });
    return;
  }

  console.error("[server]", err);
  sendJson(res, 500, { error: "Terjadi kesalahan pada server.", code: "internal_error" });
}

async function serveStatic(res, pathname) {
  let target = pathname;
  if (target === "/") target = "/index.html";

  for (const prefix of BLOCKED_PREFIXES) {
    if (target === prefix || target.startsWith(prefix + "/")) {
      throw notFound("Berkas tidak ditemukan.");
    }
  }
  if (BLOCKED_EXACT.has(target) || /\/\.[^/]+$/.test(target) || target.indexOf("/../") !== -1) {
    throw notFound("Berkas tidak ditemukan.");
  }

  const filePath = path.normalize(path.join(config.ROOT, decodeURIComponent(target)));
  if (!filePath.startsWith(config.ROOT)) throw notFound("Berkas tidak ditemukan.");

  let stat;
  try {
    stat = await fs.promises.stat(filePath);
  } catch (_) {
    throw notFound("Berkas tidak ditemukan: " + target);
  }

  if (stat.isDirectory()) {
    return serveStatic(res, path.join(target, "index.html"));
  }

  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-store",
    "Content-Length": stat.size,
  };
  if (filePath.endsWith(path.join("pwa", "service-worker.js"))) {
    headers["Service-Worker-Allowed"] = "/";
  }

  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const method = (req.method || "GET").toUpperCase();
  securityHeaders(res);

  let url;
  try {
    url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  } catch (_) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }

  try {
    const pathname = url.pathname;

    if (pathname === "/api/events") {
      if (method !== "GET") throw notFound("Metode tidak didukung.");
      await sse.handleEvents(req, res);
      return;
    }

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
        assertSameOrigin(req);
      }
      if (method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        });
        res.end();
        return;
      }

      const matched = router.match(method, pathname);
      if (!matched) throw notFound("Endpoint API tidak ditemukan.");

      let body = {};
      if (method === "POST" || method === "PATCH" || method === "PUT" || method === "DELETE") {
        body = await readJson(req);
      }

      const result = await matched.handler({
        req: req,
        res: res,
        params: matched.params,
        query: url.searchParams,
        body: body,
        url: url,
      });

      if (res.writableEnded) return;
      sendJson(res, 200, result === undefined ? { ok: true } : result);
      return;
    }

    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" });
      res.end("Method Not Allowed");
      return;
    }

    await serveStatic(res, url.pathname);
  } catch (err) {
    handleError(res, err);
  }
});

server.on("clientError", (err, socket) => {
  if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

server.listen(config.PORT, config.HOST, async () => {
  const url = "http://localhost:" + config.PORT;
  console.log("");
  console.log("  Aplikasi Kesehatan — server berjalan di " + url);
  console.log("  Autentikasi: sesi cookie HttpOnly + CSRF (tanpa Supabase Auth)");
  console.log("  AI: Gemini " + (config.AI.GEMINI_API_KEY ? "siap" : "belum dikonfigurasi") +
    " · DeepSeek " + (config.AI.DEEPSEEK_API_KEY ? "siap" : "belum dikonfigurasi"));
  console.log("  Email reset password: " + (config.smtpEnabled ? "SMTP aktif" : "SMTP belum dikonfigurasi (tautan reset dibuat admin)"));

  if (!config.DATABASE_URL) {
    console.warn("");
    console.warn("  PERINGATAN: DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi koneksi PostgreSQL.");
    console.warn("");
    return;
  }

  try {
    const row = await db.one("select now() as now, current_database() as db");
    console.log("  Database: " + row.db + " (terhubung)");
    const table = await db.one("select to_regclass('public.users') as users, to_regclass('public.auth_sessions') as sessions");
    if (!table.users || !table.sessions) {
      console.warn("");
      console.warn("  PERINGATAN: tabel autentikasi belum ada. Jalankan supabase/03_custom_auth.sql di SQL Editor.");
      console.warn("");
    }
  } catch (err) {
    console.warn("");
    console.warn("  PERINGATAN: tidak dapat terhubung ke database — " + err.message);
    console.warn("");
  }

  console.log("  Tekan Ctrl+C untuk berhenti.");
  console.log("");
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\n[server] berhenti (" + signal + ")…");
  server.close(() => {});
  await sse.stop();
  await db.close();
  setTimeout(() => process.exit(0), 300).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  console.error("[server] unhandledRejection:", reason);
});

module.exports = server;
