/* ============================================================================
   Aplikasi Kesehatan — server/routes/admin.js
   Endpoint admin: monitoring pengguna, riwayat login, log aktivitas, statistik,
   log penggunaan AI, import dataset, dan pembuatan tautan reset password.
   Seluruh endpoint dilindungi middleware requireAdmin.
   ============================================================================ */

"use strict";

const router = require("../router");
const db = require("../db");
const authService = require("../auth-service");
const { requireAdmin } = require("../session");
const { badRequest, notFound, forbidden, conflict } = require("../http");
const { logActivity } = require("../activity");
const { intInRange, text, parseBool, normalizeUsername, normalizeEmail, normalizeFullName, optionalString } = require("../validation");

const USER_COLUMNS =
  "u.id, u.full_name, u.username, u.email, u.role, u.is_active, u.created_at, u.updated_at, u.last_login";

function isUniqueViolation(err) {
  return err && err.code === "23505";
}

router.get("/api/admin/stats", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const row = await db.one(
    `select
       (select count(*)::int from public.diseases) as diseases,
       (select count(*)::int from public.symptoms) as symptoms,
       (select count(*)::int from public.disease_symptoms) as disease_symptoms,
       (select count(*)::int from public.rules) as rules,
       (select count(*)::int from public.users) as users,
       (select count(*)::int from public.users where is_active) as active_users,
       (select count(*)::int from public.diagnosis_history) as diagnosis_history,
       (select count(*)::int from public.ai_conversations) as ai_conversations,
       (select count(*)::int from public.ai_usage_logs) as ai_usage_logs,
       (select count(*)::int from public.user_activity_logs) as user_activity_logs,
       (select count(*)::int from public.auth_sessions where revoked_at is null and expires_at > now()) as active_sessions`
  );
  return row;
});

router.get("/api/admin/users", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);

  const q = text(ctx.query.get("q") || "", 120);
  const role = ctx.query.get("role") || "";
  const status = ctx.query.get("status") || "";
  const limit = intInRange(ctx.query.get("limit"), 1, 100, 20);
  const page = intInRange(ctx.query.get("page"), 1, 10000, 1);
  const offset = (page - 1) * limit;

  const params = [];
  const where = [];

  if (q) {
    params.push("%" + q + "%");
    where.push(
      "(coalesce(u.username, '') ilike $" +
        params.length +
        " or coalesce(u.email, '') ilike $" +
        params.length +
        " or coalesce(u.full_name, '') ilike $" +
        params.length +
        ")"
    );
  }
  if (role === "admin" || role === "user") {
    params.push(role);
    where.push("u.role = $" + params.length);
  }
  if (status === "active" || status === "inactive") {
    where.push("u.is_active = " + (status === "active" ? "true" : "false"));
  }

  const whereSql = where.length ? " where " + where.join(" and ") : "";

  const countRow = await db.one("select count(*)::int as count from public.users u" + whereSql, params);

  const listParams = params.concat([limit, offset]);
  const rows = await db.many(
    `select ${USER_COLUMNS},
       (select count(*)::int from public.diagnosis_history d where d.user_id = u.id) as diagnosis_count,
       (select count(*)::int from public.user_activity_logs a where a.user_id = u.id) as activity_count,
       (select count(*)::int from public.auth_sessions s
          where s.user_id = u.id and s.revoked_at is null and s.expires_at > now()) as active_sessions
     from public.users u${whereSql}
     order by u.created_at desc
     limit $${params.length + 1} offset $${params.length + 2}`,
    listParams
  );

  return { data: rows, count: countRow.count, page: page, limit: limit };
});

router.get("/api/admin/users/:id", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);

  const user = await db.one(`select ${USER_COLUMNS} from public.users u where u.id = $1`, [ctx.params.id]);
  if (!user) throw notFound("Pengguna tidak ditemukan.");

  const stats = await db.one(
    `select
       (select count(*)::int from public.diagnosis_history where user_id = $1) as diagnoses,
       (select count(*)::int from public.ai_conversations where user_id = $1) as conversations,
       (select count(*)::int from public.user_activity_logs where user_id = $1) as activities,
       (select count(*)::int from public.ai_usage_logs where user_id = $1) as ai_calls,
       (select count(*)::int from public.auth_sessions
          where user_id = $1 and revoked_at is null and expires_at > now()) as active_sessions`,
    [user.id]
  );

  const sessions = await db.many(
    `select id, ip_address, user_agent, created_at, last_seen_at, expires_at, revoked_at
     from public.auth_sessions
     where user_id = $1
     order by created_at desc
     limit 10`,
    [user.id]
  );

  const activity = await db.many(
    `select id, activity_type, activity_description, ip_address, user_agent, page_url, metadata, created_at
     from public.user_activity_logs
     where user_id = $1
     order by created_at desc
     limit 25`,
    [user.id]
  );

  const logins = await db.many(
    `select id, activity_type, activity_description, ip_address, user_agent, created_at
     from public.user_activity_logs
     where user_id = $1 and activity_type in ('login_success', 'login_failed', 'login_blocked', 'logout')
     order by created_at desc
     limit 25`,
    [user.id]
  );

  const pages = await db.many(
    `select page_url,
            count(*)::int as visits,
            max(created_at) as last_access
     from public.user_activity_logs
     where user_id = $1 and page_url is not null and page_url <> ''
     group by page_url
     order by visits desc
     limit 25`,
    [user.id]
  );

  const lastDiagnosis = await db.one(
    `select id, result, confidence, created_at
     from public.diagnosis_history
     where user_id = $1
     order by created_at desc
     limit 1`,
    [user.id]
  );

  return {
    user: user,
    stats: stats,
    sessions: sessions,
    activity: activity,
    logins: logins,
    pages: pages,
    last_diagnosis: lastDiagnosis,
  };
});

async function countOtherActiveAdmins(userId) {
  const row = await db.one(
    "select count(*)::int as count from public.users where role = 'admin' and is_active and id <> $1",
    [userId]
  );
  return row.count;
}

router.patch("/api/admin/users/:id", async (ctx) => {
  const session = await requireAdmin(ctx.req, ctx.res);
  const target = await db.one("select * from public.users where id = $1", [ctx.params.id]);
  if (!target) throw notFound("Pengguna tidak ditemukan.");

  const body = ctx.body || {};
  const patch = {};

  if (body.full_name !== undefined) patch.full_name = normalizeFullName(body.full_name);
  if (body.username !== undefined) patch.username = normalizeUsername(body.username);
  if (body.email !== undefined) patch.email = normalizeEmail(body.email);
  if (body.role !== undefined) {
    if (!["admin", "user"].includes(body.role)) throw badRequest("Role tidak valid.");
    patch.role = body.role;
  }
  if (body.is_active !== undefined) {
    const value = parseBool(body.is_active);
    if (value === null) throw badRequest("Status akun tidak valid.");
    patch.is_active = value;
  }

  if (!Object.keys(patch).length) throw badRequest("Tidak ada perubahan yang dikirim.");

  const isSelf = target.id === session.user.id;
  if (isSelf && patch.role && patch.role !== target.role) {
    throw forbidden("Anda tidak dapat mengubah role akun sendiri.");
  }
  if (isSelf && patch.is_active === false) {
    throw forbidden("Anda tidak dapat menonaktifkan akun sendiri.");
  }

  const losesAdmin =
    target.role === "admin" && ((patch.role && patch.role !== "admin") || patch.is_active === false);
  if (losesAdmin) {
    const others = await countOtherActiveAdmins(target.id);
    if (others === 0) throw badRequest("Minimal harus ada satu admin aktif. Angkat admin lain terlebih dahulu.");
  }

  const sets = [];
  const params = [];
  Object.keys(patch).forEach((key) => {
    params.push(patch[key]);
    sets.push(key + " = $" + params.length);
  });
  params.push(target.id);

  let updated;
  try {
    updated = await db.one(
      "update public.users set " + sets.join(", ") + ", updated_at = now() where id = $" + params.length + " returning " + authService.PUBLIC_USER_COLUMNS,
      params
    );
  } catch (err) {
    if (isUniqueViolation(err)) {
      const constraint = String(err.constraint || "");
      throw conflict(constraint.indexOf("email") !== -1 ? "Email sudah digunakan pengguna lain." : "Username sudah digunakan pengguna lain.");
    }
    throw err;
  }

  if (patch.is_active === false) {
    await db.query("update public.auth_sessions set revoked_at = now() where user_id = $1 and revoked_at is null", [target.id]);
  }

  await logActivity({
    userId: target.id,
    type: "admin_user_updated",
    description: "Admin memperbarui akun pengguna",
    req: ctx.req,
    pageUrl: "/admin.html",
    metadata: { admin_id: session.user.id, changes: patch },
  });

  return updated;
});

router.delete("/api/admin/users/:id", async (ctx) => {
  const session = await requireAdmin(ctx.req, ctx.res);
  if (ctx.params.id === session.user.id) throw forbidden("Anda tidak dapat menghapus akun sendiri.");

  const target = await db.one("select id, role, is_active, email from public.users where id = $1", [ctx.params.id]);
  if (!target) throw notFound("Pengguna tidak ditemukan.");

  if (target.role === "admin" && target.is_active) {
    const others = await countOtherActiveAdmins(target.id);
    if (others === 0) throw badRequest("Minimal harus ada satu admin aktif. Angkat admin lain terlebih dahulu.");
  }

  await db.query("delete from public.users where id = $1", [target.id]);

  await logActivity({
    userId: null,
    type: "admin_user_deleted",
    description: "Admin menghapus akun " + (target.email || target.id),
    req: ctx.req,
    pageUrl: "/admin.html",
    metadata: { admin_id: session.user.id, deleted_user_id: target.id },
  });

  return { ok: true };
});

router.post("/api/admin/users/:id/reset-password", async (ctx) => {
  const session = await requireAdmin(ctx.req, ctx.res);
  const result = await authService.adminCreateResetLink(session, ctx.params.id, ctx.req);

  await logActivity({
    userId: session.user.id,
    type: "admin_action",
    description: "Membuat tautan reset password",
    req: ctx.req,
    pageUrl: "/admin.html",
    metadata: { target_user_id: ctx.params.id },
  });

  return result;
});

router.get("/api/admin/activity", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);

  const userId = ctx.query.get("user_id") || "";
  const type = ctx.query.get("type") || "";
  const q = text(ctx.query.get("q") || "", 120);
  const from = ctx.query.get("from") || "";
  const to = ctx.query.get("to") || "";
  const onlyLogins = ctx.query.get("logins") === "1";
  const limit = intInRange(ctx.query.get("limit"), 1, 200, 50);
  const page = intInRange(ctx.query.get("page"), 1, 10000, 1);
  const offset = (page - 1) * limit;

  const params = [];
  const where = [];

  if (userId) {
    params.push(userId);
    where.push("a.user_id = $" + params.length);
  }
  if (type) {
    params.push(type);
    where.push("a.activity_type = $" + params.length);
  }
  if (onlyLogins) {
    where.push("a.activity_type in ('login_success', 'login_failed', 'login_blocked', 'logout')");
  }
  if (from) {
    params.push(from);
    where.push("a.created_at >= $" + params.length + "::timestamptz");
  }
  if (to) {
    params.push(to);
    where.push("a.created_at <= $" + params.length + "::timestamptz");
  }
  if (q) {
    params.push("%" + q + "%");
    where.push(
      "(coalesce(a.activity_description, '') ilike $" +
        params.length +
        " or coalesce(a.page_url, '') ilike $" +
        params.length +
        " or coalesce(u.username, '') ilike $" +
        params.length +
        " or coalesce(u.email, '') ilike $" +
        params.length +
        " or coalesce(u.full_name, '') ilike $" +
        params.length +
        ")"
    );
  }

  const whereSql = where.length ? " where " + where.join(" and ") : "";

  const countRow = await db.one(
    "select count(*)::int as count from public.user_activity_logs a left join public.users u on u.id = a.user_id" + whereSql,
    params
  );

  const rows = await db.many(
    `select a.id, a.user_id, a.activity_type, a.activity_description, a.ip_address, a.user_agent,
            a.page_url, a.metadata, a.created_at,
            u.username, u.email, u.full_name
     from public.user_activity_logs a
     left join public.users u on u.id = a.user_id${whereSql}
     order by a.created_at desc
     limit $${params.length + 1} offset $${params.length + 2}`,
    params.concat([limit, offset])
  );

  return { data: rows, count: countRow.count, page: page, limit: limit };
});

router.get("/api/admin/usage-logs", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const provider = ctx.query.get("provider") || "";
  const onlyErrors = ctx.query.get("errors") === "1";
  const limit = intInRange(ctx.query.get("limit"), 1, 200, 60);

  const params = [];
  const where = [];
  if (provider === "gemini" || provider === "deepseek") {
    params.push(provider);
    where.push("provider = $" + params.length);
  }
  if (onlyErrors) where.push("success = false");

  const whereSql = where.length ? " where " + where.join(" and ") : "";
  const countRow = await db.one("select count(*)::int as count from public.ai_usage_logs" + whereSql, params);
  const rows = await db.many(
    `select id, user_id, provider, mode, success, http_status, error, model,
            prompt_tokens, completion_tokens, total_tokens, latency_ms, created_at
     from public.ai_usage_logs${whereSql}
     order by created_at desc
     limit $${params.length + 1}`,
    params.concat([limit])
  );

  return { data: rows, count: countRow.count };
});

router.get("/api/admin/dataset-imports", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  return db.many("select * from public.dataset_imports order by created_at desc limit 20");
});

router.post("/api/admin/dataset-imports", async (ctx) => {
  const session = await requireAdmin(ctx.req, ctx.res);
  const body = ctx.body || {};

  const row = await db.one(
    `insert into public.dataset_imports
       (user_id, filename, rows_total, rows_valid, rows_invalid, diseases_upserted,
        symptoms_upserted, relationships_upserted, errors)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
     returning *`,
    [
      session.user.id,
      optionalString(body.filename, 260),
      intInRange(body.rows_total, 0, 10000000, 0),
      intInRange(body.rows_valid, 0, 10000000, 0),
      intInRange(body.rows_invalid, 0, 10000000, 0),
      intInRange(body.diseases_upserted, 0, 10000000, 0),
      intInRange(body.symptoms_upserted, 0, 10000000, 0),
      intInRange(body.relationships_upserted, 0, 10000000, 0),
      JSON.stringify(Array.isArray(body.errors) ? body.errors.slice(0, 200) : []),
    ]
  );

  await logActivity({
    userId: session.user.id,
    type: "dataset_import",
    description: "Import dataset: " + (row.filename || "tanpa nama"),
    req: ctx.req,
    pageUrl: "/admin.html",
    metadata: { dataset_import_id: row.id, rows_valid: row.rows_valid },
  });

  return row;
});

module.exports = {};
