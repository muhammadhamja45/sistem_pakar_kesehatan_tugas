// ============================================================================
// Dev tool: deploy backend Aplikasi Kesehatan ke project Supabase lewat Management API.
//
// Melakukan, secara berurutan:
//   1. Menjalankan supabase/01_schema.sql (tabel + RLS + realtime)
//   2. Menjalankan supabase/02_seed_dataset.sql (knowledge base Kaggle)
//   3. Verifikasi jumlah data
//   4. Menyetel secrets Edge Functions (GEMINI_API_KEY, DEEPSEEK_API_KEY, ...)
//   5. Men-deploy Edge Functions gemini-chat & deepseek-chat (tanpa Docker)
//
// Tidak menyimpan kredensial di dalam file ini — semua dari argumen/env.
//
// Usage:
//   node tools/deploy_supabase.js --token sbp_xxx
//   node tools/deploy_supabase.js --token sbp_xxx --secrets-only
//   node tools/deploy_supabase.js --token sbp_xxx --functions-only
//   node tools/deploy_supabase.js --token sbp_xxx --skip-functions
//
// Secrets dibaca dari environment:
//   GEMINI_API_KEY=... DEEPSEEK_API_KEY=... node tools/deploy_supabase.js --token sbp_xxx
//   (opsional: GEMINI_MODEL, GEMINI_FALLBACK_MODELS, DEEPSEEK_MODEL)
//
// Token dibuat di https://supabase.com/dashboard/account/tokens dan sebaiknya
// dicabut kembali setelah deploy selesai.
// ============================================================================
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const DEFAULT_PROJECT_REF = "vlgdoouhnvwedmujcgcc";
const API = "https://api.supabase.com/v1";

const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
}
const has = (name) => args.indexOf("--" + name) !== -1;

const token = argValue("token") || process.env.SUPABASE_ACCESS_TOKEN;
const projectRef = argValue("ref") || process.env.SUPABASE_PROJECT_REF || DEFAULT_PROJECT_REF;

if (!token) {
  console.error("Token wajib: --token sbp_xxx (buat di supabase.com/dashboard/account/tokens)");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};

async function runSQL(label, relativePath) {
  const sql = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  process.stdout.write(`\n▶ ${label} (${(sql.length / 1024).toFixed(1)} KB)… `);
  const res = await fetch(`${API}/projects/${projectRef}/database/query`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.log(`GAGAL ${res.status}`);
    console.error(text.slice(0, 2000));
    throw new Error("SQL GAGAL: " + label);
  }
  console.log("OK");
  if (text.trim()) {
    console.log("  respons:", text.slice(0, 900).replace(/\s+/g, " "));
  }
}

async function setSecrets() {
  const pairs = [];
  if (process.env.GEMINI_API_KEY) pairs.push({ name: "GEMINI_API_KEY", value: process.env.GEMINI_API_KEY });
  if (process.env.DEEPSEEK_API_KEY) pairs.push({ name: "DEEPSEEK_API_KEY", value: process.env.DEEPSEEK_API_KEY });
  if (process.env.GEMINI_MODEL) pairs.push({ name: "GEMINI_MODEL", value: process.env.GEMINI_MODEL });
  if (process.env.GEMINI_FALLBACK_MODELS) pairs.push({ name: "GEMINI_FALLBACK_MODELS", value: process.env.GEMINI_FALLBACK_MODELS });
  if (process.env.DEEPSEEK_MODEL) pairs.push({ name: "DEEPSEEK_MODEL", value: process.env.DEEPSEEK_MODEL });

  if (!pairs.length) {
    console.log("\n⏭ Secrets dilewati (GEMINI_API_KEY / DEEPSEEK_API_KEY tidak ada di environment).");
    return;
  }
  process.stdout.write(`\n▶ Set secrets: ${pairs.map((p) => p.name).join(", ")}… `);
  const res = await fetch(`${API}/projects/${projectRef}/secrets`, {
    method: "POST",
    headers,
    body: JSON.stringify(pairs),
  });
  if (!res.ok) {
    console.log(`GAGAL ${res.status}`);
    console.error((await res.text()).slice(0, 800));
    throw new Error("Gagal menyetel secrets");
  }
  console.log("OK");
}

function deployFunctions() {
  console.log("\n▶ Deploy Edge Functions (gemini-chat, deepseek-chat)…");
  const root = path.join(__dirname, "..");
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const result = spawnSync(
    npx,
    [
      "--yes",
      "supabase@latest",
      "functions",
      "deploy",
      "gemini-chat",
      "deepseek-chat",
      "--project-ref",
      projectRef,
      "--use-api",
      "--yes",
    ],
    {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { ...process.env, SUPABASE_ACCESS_TOKEN: token },
    }
  );
  if (result.status !== 0) {
    throw new Error("Gagal men-deploy Edge Functions (exit " + result.status + ")");
  }
  console.log("✔ Edge Functions ter-deploy.");
}

async function verify() {
  const sql = `
    select 'penyakit' as entitas, count(*)::int as jumlah from public.diseases
    union all select 'gejala', count(*)::int from public.symptoms
    union all select 'relasi', count(*)::int from public.disease_symptoms
    union all select 'rules', count(*)::int from public.rules
    union all select 'kondisi rule', count(*)::int from public.rule_conditions
    union all select 'profiles', count(*)::int from public.profiles;
    select count(*)::int as auth_users from auth.users;`;
  process.stdout.write("\n▶ Verifikasi isi database… ");
  const res = await fetch(`${API}/projects/${projectRef}/database/query`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query: sql }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.log(`GAGAL ${res.status}`);
    console.error(text.slice(0, 800));
    throw new Error("Verifikasi gagal");
  }
  console.log("OK");
  try {
    const rows = JSON.parse(text);
    (Array.isArray(rows) ? rows : [rows]).forEach((r) =>
      console.log(`   ${r.entitas || "auth_users"}: ${r.jumlah ?? r.auth_users}`)
    );
  } catch {
    console.log("  respons:", text.slice(0, 600));
  }
}

(async () => {
  try {
    const secretsOnly = has("secrets-only");
    const functionsOnly = has("functions-only");

    if (!secretsOnly && !functionsOnly) {
      await runSQL("Schema (01_schema.sql)", "supabase/01_schema.sql");
      await runSQL("Seed dataset (02_seed_dataset.sql)", "supabase/02_seed_dataset.sql");
      await verify();
    }
    if (!functionsOnly) await setSecrets();
    if (!has("skip-functions") && !secretsOnly) deployFunctions();
    console.log("\n✔ Selesai.");
  } catch (err) {
    console.error("\n✖ " + (err && err.message ? err.message : err));
    process.exitCode = 1;
  }
})();
