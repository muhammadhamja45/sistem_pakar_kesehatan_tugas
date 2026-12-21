/* ============================================================================
   Aplikasi Kesehatan — server/routes/kb.js
   CRUD basis pengetahuan untuk admin panel. Nama tabel dan kolom dibatasi
   whitelist; nilai selalu dikirim sebagai parameter binding.
   ============================================================================ */

"use strict";

const router = require("../router");
const db = require("../db");
const { requireAdmin } = require("../session");
const { badRequest, notFound } = require("../http");
const { intInRange } = require("../validation");

const TABLES = {
  diseases: {
    columns: ["id", "name", "description", "category", "prevention", "profile_stats", "created_at", "updated_at"],
    writable: ["name", "description", "category", "prevention", "profile_stats"],
    jsonColumns: ["profile_stats"],
    conflicts: ["name"],
    order: "name",
  },
  symptoms: {
    columns: ["id", "name", "name_local", "description", "category", "icon", "created_at", "updated_at"],
    writable: ["name", "name_local", "description", "category", "icon"],
    jsonColumns: [],
    conflicts: ["name"],
    order: "name_local",
  },
  disease_symptoms: {
    columns: ["id", "disease_id", "symptom_id", "weight", "created_at"],
    writable: ["disease_id", "symptom_id", "weight"],
    jsonColumns: [],
    conflicts: ["disease_id", "symptom_id"],
    order: "created_at",
  },
  rules: {
    columns: ["id", "disease_id", "rule_name", "priority", "created_at"],
    writable: ["disease_id", "rule_name", "priority"],
    jsonColumns: [],
    conflicts: ["disease_id", "rule_name"],
    order: "rule_name",
  },
  rule_conditions: {
    columns: ["id", "rule_id", "symptom_id", "operator", "weight"],
    writable: ["rule_id", "symptom_id", "operator", "weight"],
    jsonColumns: [],
    conflicts: ["rule_id", "symptom_id"],
    order: "id",
  },
};

function tableConfig(name) {
  const config = TABLES[name];
  if (!config) throw notFound("Tabel tidak dikenal.");
  return config;
}

function assertColumn(config, column) {
  if (!config.columns.includes(column)) throw badRequest("Kolom tidak dikenal: " + column);
  return column;
}

function parseSelect(config, value) {
  if (!value || value === "*") return config.columns.join(", ");
  const parts = String(value)
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  if (!parts.length) return config.columns.join(", ");
  parts.forEach((c) => assertColumn(config, c));
  return parts.join(", ");
}

function insertStatement(config, tableName, rows) {
  if (!Array.isArray(rows) || !rows.length) throw badRequest("Data yang dikirim kosong.");

  const keys = [];
  config.writable.forEach((key) => {
    if (rows.some((row) => row && Object.prototype.hasOwnProperty.call(row, key))) keys.push(key);
  });
  if (!keys.length) throw badRequest("Tidak ada kolom yang dapat disimpan.");

  const params = [];
  const valuesSql = rows.map((row) => {
    const placeholders = keys.map((key) => {
      let value = row[key];
      if (value === undefined) value = null;
      if (config.jsonColumns.includes(key) && value !== null) value = JSON.stringify(value);
      params.push(value);
      return "$" + params.length;
    });
    return "(" + placeholders.join(", ") + ")";
  });

  return { keys: keys, params: params, valuesSql: valuesSql };
}

function normalizeRow(row) {
  if (!row || typeof row !== "object") throw badRequest("Baris data tidak valid.");
  return row;
}

router.get("/api/kb/:table", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const config = tableConfig(ctx.params.table);

  const select = parseSelect(config, ctx.query.get("select"));
  const params = [];
  const where = [];

  ctx.query.forEach((value, key) => {
    if (key.indexOf("eq.") === 0) {
      params.push(value);
      where.push("(" + assertColumn(config, key.slice(3)) + "::text = $" + params.length + "::text)");
    } else if (key.indexOf("ilike.") === 0) {
      params.push("%" + value + "%");
      where.push(assertColumn(config, key.slice(6)) + "::text ilike $" + params.length);
    } else if (key.indexOf("in.") === 0) {
      const values = String(value)
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      if (!values.length) continue;
      params.push(values);
      where.push(assertColumn(config, key.slice(3)) + "::text = any($" + params.length + "::text[])");
    }
  });

  const orderBy = ctx.query.get("order") ? assertColumn(config, ctx.query.get("order")) : config.order;
  const ascending = ctx.query.get("ascending") !== "false";
  const limit = ctx.query.get("limit") ? intInRange(ctx.query.get("limit"), 1, 5000, 5000) : null;
  const wantCount = ctx.query.get("count") === "1" || ctx.query.get("count") === "exact";

  let sql = "select " + select + " from public." + ctx.params.table;
  if (where.length) sql += " where " + where.join(" and ");
  sql += " order by " + orderBy + (ascending ? " asc" : " desc");
  if (limit) sql += " limit " + limit;

  const data = await db.many(sql, params);

  if (wantCount) {
    let countSql = "select count(*)::int as count from public." + ctx.params.table;
    if (where.length) countSql += " where " + where.join(" and ");
    const countRow = await db.one(countSql, params);
    return { data: data, count: countRow.count };
  }
  return data;
});

router.post("/api/kb/:table/upsert", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const config = tableConfig(ctx.params.table);
  const body = ctx.body || {};
  const rows = Array.isArray(body.rows) ? body.rows.map(normalizeRow) : null;
  if (!rows) throw badRequest("rows harus berupa array.");

  const requestConflicts = body.on_conflict
    ? String(body.on_conflict)
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
    : config.conflicts;

  requestConflicts.forEach((column) => {
    if (!config.columns.includes(column)) throw badRequest("Kolom konflik tidak dikenal: " + column);
  });
  if (!requestConflicts.length) throw badRequest("Kolom konflik tidak ditentukan.");

  if (rows.length > 2000) throw badRequest("Maksimal 2000 baris per permintaan.");

  const statement = insertStatement(config, ctx.params.table, rows);
  const updates = statement.keys
    .filter((key) => !requestConflicts.includes(key))
    .map((key) => key + " = excluded." + key);

  const sql =
    "insert into public." +
    ctx.params.table +
    " (" +
    statement.keys.join(", ") +
    ") values " +
    statement.valuesSql.join(", ") +
    " on conflict (" +
    requestConflicts.join(", ") +
    ") " +
    (updates.length ? "do update set " + updates.join(", ") : "do nothing") +
    " returning " +
    config.columns.join(", ");

  return db.many(sql, statement.params);
});

router.post("/api/kb/:table", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const config = tableConfig(ctx.params.table);
  const body = ctx.body;
  const rows = Array.isArray(body) ? body.map(normalizeRow) : [normalizeRow(body)];

  const statement = insertStatement(config, ctx.params.table, rows);
  const sql =
    "insert into public." +
    ctx.params.table +
    " (" +
    statement.keys.join(", ") +
    ") values " +
    statement.valuesSql.join(", ") +
    " returning " +
    config.columns.join(", ");

  const inserted = await db.many(sql, statement.params);
  return Array.isArray(body) ? inserted : inserted[0];
});

router.patch("/api/kb/:table/:id", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const config = tableConfig(ctx.params.table);
  const body = normalizeRow(ctx.body || {});

  const sets = [];
  const params = [];
  config.writable.forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(body, key)) return;
    let value = body[key];
    if (config.jsonColumns.includes(key) && value !== null) value = JSON.stringify(value);
    params.push(value);
    sets.push(key + " = $" + params.length);
  });
  if (!sets.length) throw badRequest("Tidak ada perubahan yang dikirim.");

  params.push(ctx.params.id);
  const row = await db.one(
    "update public." +
      ctx.params.table +
      " set " +
      sets.join(", ") +
      " where id = $" +
      params.length +
      " returning " +
      config.columns.join(", "),
    params
  );
  if (!row) throw notFound("Data tidak ditemukan.");
  return row;
});

router.del("/api/kb/:table/:id", async (ctx) => {
  await requireAdmin(ctx.req, ctx.res);
  const config = tableConfig(ctx.params.table);
  const row = await db.one(
    "delete from public." + ctx.params.table + " where id = $1 returning " + config.columns.join(", "),
    [ctx.params.id]
  );
  if (!row) throw notFound("Data tidak ditemukan.");
  return { ok: true, deleted: row };
});

module.exports = { TABLES };
