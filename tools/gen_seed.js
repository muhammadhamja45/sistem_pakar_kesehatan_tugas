// Dev tool (build step): converts the knowledge base source (dataset/clean.json
// + dataset/content.json + dataset/symptoms.json + dataset/symptom_map.json)
// into supabase/02_seed_dataset.sql (idempotent upserts for the knowledge base).
// Run: node tools/gen_seed.js
const fs = require("fs");
const path = require("path");
const { buildKb } = require("./kb_source");

const DATA_DIR = path.join(__dirname, "..", "dataset");
const content = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "content.json"), "utf8"));
const kb = buildKb();

const q = (v) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);

const diseases = [...kb.diseases].sort((a, b) => a.name.localeCompare(b.name));
const symptoms = [...kb.catalog].sort((a, b) => a.name.localeCompare(b.name));

const ruleName = new Map();
diseases.forEach((d, i) => ruleName.set(d.name, `RULE-${String(i + 1).padStart(3, "0")}`));

const L = [];
const p = (...rows) => L.push(...rows);

const relationCount = diseases.reduce((a, d) => a + d.symptoms.length, 0);

p(
  "-- ============================================================================",
  "-- SISTEM PAKAR DIAGNOSIS PENYAKIT — SEED DATASET (KNOWLEDGE BASE)",
  "-- ============================================================================",
  "-- Sumber:",
  "--   - Kaggle \"Disease Symptoms and Patient Profile Dataset\" (bobot empiris 4 gejala)",
  "--     https://www.kaggle.com/datasets/uom190346a/disease-symptoms-and-patient-profile-dataset",
  "--   - Katalog gejala terkurasi (dataset/symptoms.json) + pemetaan gejala per penyakit",
  "--     (dataset/symptom_map.json, dihasilkan tools/gen_symptom_map.js)",
  "-- Dihasilkan otomatis oleh tools/gen_seed.js — JANGAN edit manual.",
  "--",
  "-- CARA PAKAI:",
  "--   1. Jalankan supabase/01_schema.sql terlebih dahulu",
  "--   2. Buka Supabase Dashboard -> SQL Editor -> New query",
  "--   3. Copy SELURUH isi file ini, paste, lalu klik RUN",
  "--",
  `-- Statistik: ${diseases.length} penyakit, ${symptoms.length} gejala, ` +
    `${relationCount} relasi penyakit-gejala, ${diseases.filter((d) => d.symptoms.length).length} rule`,
  "-- ============================================================================",
  "",
  "begin;",
  ""
);

// 1. Gejala -------------------------------------------------------------------
p("-- 1) GEJALA ------------------------------------------------------------------", "insert into public.symptoms (name, name_local, description, category, icon) values");
symptoms.forEach((s, i) => {
  p(
    `  (${q(s.name)}, ${q(s.name_local)}, ${q(s.description)}, ${q(s.category)}, ${q(s.icon)})` +
      (i === symptoms.length - 1 ? "" : ",")
  );
});
p(
  "on conflict (name) do update set",
  "  name_local = excluded.name_local,",
  "  description = excluded.description,",
  "  category = excluded.category,",
  "  icon = excluded.icon;",
  ""
);

// 2. Penyakit -----------------------------------------------------------------
p("-- 2) PENYAKIT ----------------------------------------------------------------", "insert into public.diseases (name, description, category, prevention, profile_stats) values");
diseases.forEach((d, i) => {
  const c = content[d.name] || {};
  p(
    `  (${q(d.name)}, ${q(c.description)}, ${q(c.category)}, ${q(c.prevention)}, ${q(JSON.stringify(d.profile_stats))}::jsonb)` +
      (i === diseases.length - 1 ? "" : ",")
  );
});
p(
  "on conflict (name) do update set",
  "  description = excluded.description,",
  "  category = excluded.category,",
  "  prevention = excluded.prevention,",
  "  profile_stats = excluded.profile_stats;",
  ""
);

// 3. Relasi penyakit <-> gejala ----------------------------------------------
const rel = [];
for (const d of diseases) for (const s of d.symptoms) rel.push([d.name, s.name, s.weight]);

p(
  "-- 3) RELASI PENYAKIT <-> GEJALA (bobot: empiris dataset atau tingkat utama/sering/kadang) --",
  "with data(disease_name, symptom_name, weight) as (values"
);
rel.forEach(([dn, sn, w], i) => {
  p(`  (${q(dn)}, ${q(sn)}, ${w})` + (i === rel.length - 1 ? "" : ","));
});
p(
  ")",
  "insert into public.disease_symptoms (disease_id, symptom_id, weight)",
  "select d.id, s.id, data.weight",
  "from data",
  "join public.diseases d on d.name = data.disease_name",
  "join public.symptoms s on s.name = data.symptom_name",
  "on conflict (disease_id, symptom_id) do update set weight = excluded.weight;",
  ""
);

// 4. Rules --------------------------------------------------------------------
p(
  "-- 4) RULES (satu rule forward-chaining per penyakit) -------------------------",
  "with data(disease_name, rule_name, priority) as (values"
);
diseases.forEach((d, i) => {
  p(`  (${q(d.name)}, ${q(ruleName.get(d.name))}, ${i + 1})` + (i === diseases.length - 1 ? "" : ","));
});
p(
  ")",
  "insert into public.rules (disease_id, rule_name, priority)",
  "select d.id, data.rule_name, data.priority",
  "from data",
  "join public.diseases d on d.name = data.disease_name",
  "on conflict (disease_id, rule_name) do update set priority = excluded.priority;",
  ""
);

// 5. Kondisi rule -------------------------------------------------------------
p(
  "-- 5) KONDISI RULE (gejala + bobot yang dinilai oleh sistem pakar) ------------",
  "with data(disease_name, symptom_name, weight) as (values"
);
rel.forEach(([dn, sn, w], i) => {
  p(`  (${q(dn)}, ${q(sn)}, ${w})` + (i === rel.length - 1 ? "" : ","));
});
p(
  ")",
  "insert into public.rule_conditions (rule_id, symptom_id, operator, weight)",
  "select r.id, s.id, '=', data.weight",
  "from data",
  "join public.diseases d on d.name = data.disease_name",
  "join public.rules r on r.disease_id = d.id",
  "join public.symptoms s on s.name = data.symptom_name",
  "on conflict (rule_id, symptom_id) do update set operator = excluded.operator, weight = excluded.weight;",
  ""
);

p(
  "commit;",
  "",
  "-- ---------------------------------------------------------------------------",
  "-- Verifikasi hasil seed (opsional, akan menampilkan tabel ringkasan)",
  "-- ---------------------------------------------------------------------------",
  "select 'penyakit' as entitas, count(*)::int as jumlah from public.diseases",
  "union all select 'gejala', count(*)::int from public.symptoms",
  "union all select 'relasi penyakit-gejala', count(*)::int from public.disease_symptoms",
  "union all select 'rules', count(*)::int from public.rules",
  "union all select 'kondisi rule', count(*)::int from public.rule_conditions;",
  ""
);

const outPath = path.join(__dirname, "..", "supabase", "02_seed_dataset.sql");
fs.writeFileSync(outPath, L.join("\n"));
console.log(`Wrote ${outPath}`);
console.log(`  diseases: ${diseases.length}`);
console.log(`  symptoms: ${symptoms.length}`);
console.log(`  relationships/conditions: ${rel.length}`);
console.log(`  gejalanya per penyakit: min ${Math.min(...diseases.map((d) => d.symptoms.length))}, ` +
  `rata-rata ${(rel.length / diseases.length).toFixed(1)}, maks ${Math.max(...diseases.map((d) => d.symptoms.length))}`);
if (kb.stats.unusedSymptoms.length) console.log(`  PERINGATAN gejala tak terpakai: ${kb.stats.unusedSymptoms.join(", ")}`);
if (kb.stats.missingInCatalog.length) console.log(`  PERINGATAN kode di luar katalog: ${kb.stats.missingInCatalog.slice(0, 5).join("; ")}`);
console.log(`  size: ${(fs.statSync(outPath).size / 1024).toFixed(1)} KB`);
