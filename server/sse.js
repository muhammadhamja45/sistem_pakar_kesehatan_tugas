/* ============================================================================
   Aplikasi Kesehatan — server/sse.js
   Sinkronisasi realtime ke browser memakai Server-Sent Events.
   Backend LISTEN ke channel PostgreSQL `Aplikasi Kesehatan_events` (trigger NOTIFY pada
   ai_messages, ai_conversations, diagnosis_history) lalu meneruskan baris yang
   berubah hanya ke sesi milik pengguna yang bersangkutan.
   ============================================================================ */

"use strict";

const db = require("./db");
const { loadSession } = require("./session");

const TABLES = new Set(["ai_messages", "ai_conversations", "diagnosis_history"]);

const clients = new Map();
let listener = null;
let listenerStarting = false;
let heartbeat = null;

function addClient(userId, res) {
  let set = clients.get(userId);
  if (!set) {
    set = new Set();
    clients.set(userId, set);
  }
  set.add(res);

  res.on("close", () => {
    const current = clients.get(userId);
    if (!current) return;
    current.delete(res);
    if (!current.size) clients.delete(userId);
  });
}

function send(res, payload) {
  try {
    res.write("event: change\ndata: " + JSON.stringify(payload) + "\n\n");
  } catch (_) {
    /* koneksi sudah tertutup */
  }
}

async function fetchRow(table, id) {
  return db.one("select * from public." + table + " where id = $1", [id]);
}

async function handleNotification(message) {
  let payload;
  try {
    payload = JSON.parse(message.payload || "{}");
  } catch (_) {
    return;
  }
  if (!payload.table || !TABLES.has(payload.table) || !payload.user_id) return;

  const targets = clients.get(payload.user_id);
  if (!targets || !targets.size) return;

  let newRow = null;
  let oldRow = null;

  if (payload.op === "DELETE") {
    oldRow = { id: payload.id, user_id: payload.user_id };
  } else {
    try {
      newRow = await fetchRow(payload.table, payload.id);
    } catch (err) {
      console.warn("[sse] gagal memuat baris:", err.message);
      return;
    }
    if (!newRow) return;
    if (payload.op === "UPDATE") oldRow = { id: payload.id, user_id: payload.user_id };
  }

  const body = {
    table: payload.table,
    op: payload.op,
    new: newRow,
    old: oldRow,
    user_id: payload.user_id,
  };

  targets.forEach((res) => send(res, body));
}

function startListener() {
  if (listener || listenerStarting) return;
  listenerStarting = true;

  try {
    listener = db.createClient();
  } catch (err) {
    listenerStarting = false;
    console.warn("[sse] listener tidak tersedia:", err.message);
    return;
  }

  listener.on("notification", (message) => {
    handleNotification(message).catch((err) => console.warn("[sse] notifikasi gagal:", err.message));
  });

  listener.on("error", (err) => {
    console.warn("[sse] koneksi listener terputus:", err.message);
    const dead = listener;
    listener = null;
    listenerStarting = false;
    if (dead) dead.end().catch(() => {});
    setTimeout(startListener, 5000).unref();
  });

  listener.connect((err) => {
    listenerStarting = false;
    if (err) {
      console.warn("[sse] gagal LISTEN:", err.message);
      listener = null;
      setTimeout(startListener, 5000).unref();
      return;
    }
    listener.query("LISTEN Aplikasi Kesehatan_events", (listenErr) => {
      if (listenErr) console.warn("[sse] gagal LISTEN channel:", listenErr.message);
    });
  });
}

function startHeartbeat() {
  if (heartbeat) return;
  heartbeat = setInterval(() => {
    clients.forEach((set) => {
      set.forEach((res) => {
        try {
          res.write(": ping\n\n");
        } catch (_) {
          /* abaikan */
        }
      });
    });
  }, 25000);
  heartbeat.unref();
}

async function handleEvents(req, res) {
  const session = await loadSession(req);
  if (!session) {
    res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Unauthorized");
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");
  res.write("event: ready\ndata: {\"ok\":true}\n\n");

  addClient(session.user.id, res);
  startListener();
  startHeartbeat();

  req.on("close", () => {
    try {
      res.end();
    } catch (_) {
      /* ignore */
    }
  });
}

function clientCount() {
  let total = 0;
  clients.forEach((set) => {
    total += set.size;
  });
  return total;
}

async function stop() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  clients.forEach((set) =>
    set.forEach((res) => {
      try {
        res.end();
      } catch (_) {
        /* ignore */
      }
    })
  );
  clients.clear();
  if (listener) {
    const current = listener;
    listener = null;
    await current.end().catch(() => {});
  }
}

module.exports = { handleEvents, stop, clientCount };
