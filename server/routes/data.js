/* ============================================================================
   Aplikasi Kesehatan — server/routes/data.js
   Endpoint data milik pengguna: diagnosis, percakapan AI, preferensi, profil,
   statistik ringkas, dan pencatatan aktivitas halaman.
   Semua query memakai user_id dari sesi server — tidak pernah dari body/query.
   ============================================================================ */

"use strict";

const router = require("../router");
const db = require("../db");
const authService = require("../auth-service");
const { requireAuth } = require("../session");
const { badRequest, notFound } = require("../http");
const { logActivity } = require("../activity");
const { intInRange, optionalString, text } = require("../validation");

const MAX_JSON_CHARS = 400000;

function jsonb(value, label, fallback) {
  if (value === undefined || value === null) return fallback === undefined ? {} : fallback;
  if (typeof value !== "object") throw badRequest(label + " harus berupa objek JSON.");
  const serialized = JSON.stringify(value);
  if (serialized.length > MAX_JSON_CHARS) throw badRequest(label + " terlalu besar.");
  return value;
}

function longText(value, label, max) {
  if (value === undefined || value === null) return null;
  const out = String(value);
  if (out.length > max) throw badRequest(label + " maksimal " + max + " karakter.");
  return out;
}

function confidence(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw badRequest("Confidence harus berupa angka.");
  return Math.min(100, Math.max(0, parsed));
}

async function requireOwnDiagnosis(id, userId) {
  const row = await db.one("select id from public.diagnosis_history where id = $1 and user_id = $2", [id, userId]);
  if (!row) throw notFound("Riwayat diagnosis tidak ditemukan.");
  return row;
}

async function requireOwnConversation(id, userId) {
  const row = await db.one("select id from public.ai_conversations where id = $1 and user_id = $2", [id, userId]);
  if (!row) throw notFound("Percakapan tidak ditemukan.");
  return row;
}

/* ---------------------------------------------------------------- diagnosis */

router.get("/api/diagnoses/count", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const row = await db.one("select count(*)::int as count from public.diagnosis_history where user_id = $1", [
    session.user.id,
  ]);
  return { count: row.count };
});

router.get("/api/diagnoses/recent-symptoms", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const limit = intInRange(ctx.query.get("limit"), 1, 200, 30);
  const rows = await db.many(
    `select ds.symptom_id, s.name, s.name_local, s.icon
     from public.diagnosis_symptoms ds
     join public.diagnosis_history d on d.id = ds.diagnosis_id
     join public.symptoms s on s.id = ds.symptom_id
     where d.user_id = $1
       and d.id in (
         select id from public.diagnosis_history
         where user_id = $1
         order by created_at desc
         limit $2
       )`,
    [session.user.id, limit]
  );
  return rows.map((row) => ({
    symptom_id: row.symptom_id,
    symptoms: { name: row.name, name_local: row.name_local, icon: row.icon },
  }));
});

router.get("/api/diagnoses", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const limit = intInRange(ctx.query.get("limit"), 1, 100, 20);
  const offset = intInRange(ctx.query.get("offset"), 0, 100000, 0);
  const search = text(ctx.query.get("q") || "", 120);

  const params = [session.user.id];
  let where = "where user_id = $1";
  if (search) {
    params.push("%" + search + "%");
    where += " and result ilike $2";
  }

  const countRow = await db.one(
    "select count(*)::int as count from public.diagnosis_history " + where,
    params
  );

  params.push(limit, offset);
  const rows = await db.many(
    `select id, result, confidence, created_at, patient_profile, gemini_analysis, deepseek_analysis, notes
     from public.diagnosis_history
     ${where}
     order by created_at desc
     limit $${params.length - 1} offset $${params.length}`,
    params
  );

  return { data: rows, count: countRow.count };
});

router.post("/api/diagnoses", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const body = ctx.body || {};

  const symptomIds = Array.isArray(body.symptom_ids) ? body.symptom_ids.filter(Boolean).slice(0, 200) : [];

  const saved = await db.tx(async (client) => {
    const inserted = await client.query(
      `insert into public.diagnosis_history
         (user_id, result, confidence, expert_system_result, patient_profile, gemini_analysis, deepseek_analysis, notes)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)
       returning *`,
      [
        session.user.id,
        optionalString(body.result, 200),
        confidence(body.confidence),
        JSON.stringify(jsonb(body.expert_system_result, "Hasil sistem pakar")),
        JSON.stringify(jsonb(body.patient_profile, "Profil pasien")),
        longText(body.gemini_analysis, "Analisis Gemini", 60000),
        longText(body.deepseek_analysis, "Analisis DeepSeek", 60000),
        longText(body.notes, "Catatan", 10000),
      ]
    );
    const row = inserted.rows[0];

    if (symptomIds.length) {
      await client.query(
        `insert into public.diagnosis_symptoms (diagnosis_id, symptom_id)
         select $1, unnest($2::uuid[])
         on conflict (diagnosis_id, symptom_id) do nothing`,
        [row.id, symptomIds]
      );
    }
    return row;
  });

  await logActivity({
    userId: session.user.id,
    type: "diagnosis_created",
    description: "Menjalankan diagnosis: " + (saved.result || "tanpa hasil"),
    req: ctx.req,
    pageUrl: "/diagnosis.html",
    metadata: { diagnosis_id: saved.id, confidence: saved.confidence, symptoms: symptomIds.length },
  });

  return saved;
});

router.get("/api/diagnoses/:id", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const diagnosis = await db.one(
    "select * from public.diagnosis_history where id = $1 and user_id = $2",
    [ctx.params.id, session.user.id]
  );
  if (!diagnosis) throw notFound("Riwayat diagnosis tidak ditemukan.");

  const rows = await db.many(
    `select ds.id, ds.symptom_id, s.name, s.name_local, s.icon
     from public.diagnosis_symptoms ds
     join public.symptoms s on s.id = ds.symptom_id
     where ds.diagnosis_id = $1`,
    [diagnosis.id]
  );

  return {
    diagnosis: diagnosis,
    symptoms: rows.map((row) => ({
      id: row.id,
      symptom_id: row.symptom_id,
      symptoms: { name: row.name, name_local: row.name_local, icon: row.icon },
    })),
  };
});

router.patch("/api/diagnoses/:id", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  await requireOwnDiagnosis(ctx.params.id, session.user.id);
  const body = ctx.body || {};

  const sets = [];
  const params = [];
  if (body.gemini_analysis !== undefined) {
    params.push(longText(body.gemini_analysis, "Analisis Gemini", 60000));
    sets.push("gemini_analysis = $" + params.length);
  }
  if (body.deepseek_analysis !== undefined) {
    params.push(longText(body.deepseek_analysis, "Analisis DeepSeek", 60000));
    sets.push("deepseek_analysis = $" + params.length);
  }
  if (body.notes !== undefined) {
    params.push(longText(body.notes, "Catatan", 10000));
    sets.push("notes = $" + params.length);
  }
  if (!sets.length) throw badRequest("Tidak ada perubahan yang dikirim.");

  params.push(ctx.params.id, session.user.id);
  const row = await db.one(
    `update public.diagnosis_history set ${sets.join(", ")}
     where id = $${params.length - 1} and user_id = $${params.length}
     returning *`,
    params
  );
  if (!row) throw notFound("Riwayat diagnosis tidak ditemukan.");

  if (body.notes !== undefined) {
    await logActivity({
      userId: session.user.id,
      type: "diagnosis_note_updated",
      description: "Catatan riwayat diagnosis diperbarui",
      req: ctx.req,
      pageUrl: "/history.html",
      metadata: { diagnosis_id: row.id },
    });
  }

  return row;
});

router.del("/api/diagnoses/:id", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const row = await db.one(
    "delete from public.diagnosis_history where id = $1 and user_id = $2 returning id",
    [ctx.params.id, session.user.id]
  );
  if (!row) throw notFound("Riwayat diagnosis tidak ditemukan.");

  await logActivity({
    userId: session.user.id,
    type: "diagnosis_deleted",
    description: "Riwayat diagnosis dihapus",
    req: ctx.req,
    pageUrl: "/history.html",
    metadata: { diagnosis_id: row.id },
  });

  return { ok: true };
});

/* ------------------------------------------------------------- percakapan AI */

router.get("/api/conversations", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  return db.many(
    `select id, title, provider, diagnosis_id, created_at, updated_at
     from public.ai_conversations
     where user_id = $1
     order by updated_at desc`,
    [session.user.id]
  );
});

router.post("/api/conversations", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const body = ctx.body || {};
  const provider = ["gemini", "deepseek", "both"].includes(body.provider) ? body.provider : "both";
  const title = optionalString(body.title, 180) || "Percakapan baru";

  const row = await db.one(
    `insert into public.ai_conversations (user_id, provider, title)
     values ($1, $2, $3)
     returning id, title, provider, diagnosis_id, created_at, updated_at`,
    [session.user.id, provider, title]
  );

  await logActivity({
    userId: session.user.id,
    type: "conversation_created",
    description: "Memulai percakapan AI",
    req: ctx.req,
    pageUrl: "/assistant.html",
    metadata: { conversation_id: row.id, provider: provider },
  });

  return row;
});

router.patch("/api/conversations/:id", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  await requireOwnConversation(ctx.params.id, session.user.id);
  const body = ctx.body || {};

  const sets = [];
  const params = [];
  if (body.title !== undefined) {
    const title = optionalString(body.title, 180);
    if (!title) throw badRequest("Judul percakapan tidak boleh kosong.");
    params.push(title);
    sets.push("title = $" + params.length);
  }
  if (body.provider !== undefined) {
    if (!["gemini", "deepseek", "both"].includes(body.provider)) throw badRequest("Provider tidak dikenal.");
    params.push(body.provider);
    sets.push("provider = $" + params.length);
  }
  if (body.diagnosis_id !== undefined) {
    if (body.diagnosis_id) await requireOwnDiagnosis(body.diagnosis_id, session.user.id);
    params.push(body.diagnosis_id || null);
    sets.push("diagnosis_id = $" + params.length);
  }
  if (body.touch) sets.push("updated_at = now()");
  if (!sets.length) throw badRequest("Tidak ada perubahan yang dikirim.");

  params.push(ctx.params.id, session.user.id);
  const row = await db.one(
    `update public.ai_conversations set ${sets.join(", ")}
     where id = $${params.length - 1} and user_id = $${params.length}
     returning id, title, provider, diagnosis_id, created_at, updated_at`,
    params
  );
  if (!row) throw notFound("Percakapan tidak ditemukan.");
  return row;
});

router.del("/api/conversations/:id", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const row = await db.one(
    "delete from public.ai_conversations where id = $1 and user_id = $2 returning id",
    [ctx.params.id, session.user.id]
  );
  if (!row) throw notFound("Percakapan tidak ditemukan.");

  await logActivity({
    userId: session.user.id,
    type: "conversation_deleted",
    description: "Percakapan AI dihapus",
    req: ctx.req,
    pageUrl: "/assistant.html",
    metadata: { conversation_id: row.id },
  });

  return { ok: true };
});

router.get("/api/conversations/:id/messages", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  await requireOwnConversation(ctx.params.id, session.user.id);
  return db.many(
    `select id, conversation_id, provider, role, content, model, created_at, user_id
     from public.ai_messages
     where conversation_id = $1
     order by created_at asc, id asc`,
    [ctx.params.id]
  );
});

router.post("/api/conversations/:id/messages", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  await requireOwnConversation(ctx.params.id, session.user.id);
  const body = ctx.body || {};

  const provider = ["gemini", "deepseek", "both"].includes(body.provider) ? body.provider : "both";
  const role = ["user", "assistant", "system"].includes(body.role) ? body.role : null;
  if (!role) throw badRequest("Role pesan tidak valid.");
  const content = String(body.content || "");
  if (!content.trim()) throw badRequest("Isi pesan tidak boleh kosong.");
  if (content.length > 20000) throw badRequest("Isi pesan terlalu panjang.");

  const row = await db.one(
    `insert into public.ai_messages (conversation_id, user_id, provider, role, content, model)
     values ($1, $2, $3, $4, $5, $6)
     returning id, conversation_id, user_id, provider, role, content, model, created_at`,
    [ctx.params.id, session.user.id, provider, role, content, optionalString(body.model, 120)]
  );

  return row;
});

/* ---------------------------------------------------------------- preferensi */

async function ensurePreferences(userId) {
  const existing = await db.one("select * from public.user_preferences where user_id = $1", [userId]);
  if (existing) return existing;
  return db.one(
    `insert into public.user_preferences (user_id) values ($1)
     on conflict (user_id) do update set updated_at = now()
     returning *`,
    [userId]
  );
}

router.get("/api/preferences", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  return ensurePreferences(session.user.id);
});

router.put("/api/preferences", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  await ensurePreferences(session.user.id);
  const body = ctx.body || {};

  const sets = [];
  const params = [];
  if (body.theme !== undefined) {
    if (!["light", "dark", "system"].includes(body.theme)) throw badRequest("Tema tidak dikenal.");
    params.push(body.theme);
    sets.push("theme = $" + params.length);
  }
  if (body.default_provider !== undefined) {
    if (!["gemini", "deepseek", "both"].includes(body.default_provider)) throw badRequest("Provider tidak dikenal.");
    params.push(body.default_provider);
    sets.push("default_provider = $" + params.length);
  }
  if (!sets.length) throw badRequest("Tidak ada perubahan yang dikirim.");

  params.push(session.user.id);
  return db.one(
    `update public.user_preferences set ${sets.join(", ")}, updated_at = now()
     where user_id = $${params.length} returning *`,
    params
  );
});

/* ------------------------------------------------------------------ profil */

router.get("/api/profile", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const row = await db.one(
    `select ${authService.PUBLIC_USER_COLUMNS} from public.users where id = $1`,
    [session.user.id]
  );
  if (!row) throw notFound("Profil tidak ditemukan.");
  return row;
});

router.patch("/api/profile", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  return authService.updateProfile(session, ctx.body || {}, ctx.req);
});

/* ---------------------------------------------------------------- statistik */

router.get("/api/stats", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const row = await db.one(
    `select
       (select count(*)::int from public.diagnosis_history where user_id = $1) as diagnoses,
       (select count(*)::int from public.ai_conversations where user_id = $1) as conversations`,
    [session.user.id]
  );
  return row;
});

/* ---------------------------------------------------------------- aktivitas */

const CLIENT_ACTIVITY_TYPES = new Set([
  "page_view",
  "feature_access",
  "ai_analysis",
  "ai_chat",
  "export",
  "search",
  "logout_request",
]);

router.post("/api/activity", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const body = ctx.body || {};
  const type = String(body.activity_type || "feature_access");
  if (!CLIENT_ACTIVITY_TYPES.has(type)) throw badRequest("Jenis aktivitas tidak dikenal.");

  await logActivity({
    userId: session.user.id,
    type: type,
    description: optionalString(body.activity_description, 300) || "Aktivitas aplikasi",
    req: ctx.req,
    pageUrl: optionalString(body.page_url, 300),
    metadata: typeof body.metadata === "object" && body.metadata ? body.metadata : {},
  });

  return { ok: true };
});

module.exports = {};
