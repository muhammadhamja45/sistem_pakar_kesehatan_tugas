/* ============================================================================
   Aplikasi Kesehatan — server/activity.js
   Pencatatan aktivitas pengguna ke tabel user_activity_logs.
   Kegagalan pencatatan log tidak boleh menggagalkan permintaan utama.
   ============================================================================ */

"use strict";

const db = require("./db");
const { clientIp, userAgent } = require("./http");

async function logActivity(options) {
  const opts = options || {};
  try {
    await db.query(
      `insert into public.user_activity_logs
         (user_id, activity_type, activity_description, ip_address, user_agent, page_url, metadata)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        opts.userId || null,
        String(opts.type || "unknown").slice(0, 60),
        opts.description ? String(opts.description).slice(0, 500) : null,
        opts.ip || (opts.req ? clientIp(opts.req) : null),
        opts.userAgent || (opts.req ? userAgent(opts.req) : null),
        opts.pageUrl ? String(opts.pageUrl).slice(0, 500) : null,
        JSON.stringify(opts.metadata || {}),
      ]
    );
  } catch (err) {
    console.warn("[activity] gagal mencatat aktivitas:", err.message);
  }
}

async function countRecentFailures(identifier, ip, windowMinutes) {
  try {
    const row = await db.one(
      `select count(*)::int as count
       from public.user_activity_logs
       where activity_type = 'login_failed'
         and created_at > now() - ($1 || ' minutes')::interval
         and (
           metadata->>'identifier' = lower($2)
           or ($3 <> '' and ip_address = $3)
         )`,
      [String(windowMinutes), String(identifier || "").toLowerCase(), ip || ""]
    );
    return row ? row.count : 0;
  } catch (err) {
    console.warn("[activity] gagal menghitung percobaan login:", err.message);
    return 0;
  }
}

module.exports = { logActivity, countRecentFailures };
