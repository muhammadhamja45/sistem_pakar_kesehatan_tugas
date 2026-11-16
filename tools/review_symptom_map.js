// Dev tool: quality control pemetaan gejala (dataset/symptom_map.json).
// Meminta DeepSeek membuang gejala yang tidak lazim untuk tiap penyakit dan
// memastikan minimal 3 gejala khas per penyakit. Output ditulis ulang ke file
// yang sama (dengan cadangan .bak sebelum ditimpa).
// Run: DS_API_KEY=sk-... node tools/review_symptom_map.js
const fs = require("fs");
const path = require("path");

const API_KEY = process.env.DS_API_KEY;
if (!API_KEY) {
  console.error("DS_API_KEY env var is required");
  process.exit(1);
}

const DATA_DIR = path.join(__dirname, "..", "dataset");
const mapPath = path.join(DATA_DIR, "symptom_map.json");
const catalog = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "symptoms.json"), "utf8"));
const store = JSON.parse(fs.readFileSync(mapPath, "utf8"));

const LEVELS = ["utama", "sering", "kadang"];
const BATCH_SIZE = 8;
const MODEL = "deepseek-chat";

const catalogByName = new Map(catalog.symptoms.map((s) => [s.name, s]));
const catalogLines = catalog.symptoms.map((s) => `${s.name} | ${s.name_local} | ${s.category}`).join("\n");
const label = (code) => {
  const s = catalogByName.get(code);
  return s ? `${code} (${s.name_local})` : code;
};

const SYSTEM = `Anda melakukan quality control (QC) basis pengetahuan sistem pakar kesehatan EDUKATIF.

Untuk setiap penyakit, Anda menerima daftar gejala usulan beserta tingkatnya.

TUGAS:
- BUANG gejala yang tidak lazim / tidak relevan untuk penyakit tersebut. Contoh kesalahan yang harus dibuang: gejala batuk atau demam pada penyakit metabolik murni (mis. Diabetes), gejala kulit pada penyakit jantung, dsb.
- PERTAHANKAN gejala yang khas dan bermakna untuk penyakit itu.
- Jika setelah dibuang tersisa kurang dari 3 gejala, TAMBAHKAN gejala khas lain dari katalog sehingga minimal 3 (idealnya 4-6).
- Gejala HARUS dari katalog ini (kolom Code, harus sama persis):
${catalogLines}
- Tingkat: "utama" (hampir selalu), "sering" (umum), "kadang" (mungkin).
- Balas HANYA JSON array valid tanpa markdown fence, format:
[{"name":"<persis nama penyakit>","symptoms":[{"code":"<Code>","level":"utama|sering|kadang"}]}]
Jumlah objek harus persis sama dengan jumlah penyakit yang diminta.`;

async function callBatch(entries) {
  const body = {
    model: MODEL,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: entries
          .map((e, i) => `${i + 1}. ${e.name}\n   gejala usulan: ${e.symptoms.map((s) => `${label(s.code)} [${s.level}]`).join(", ")}`)
          .join("\n"),
      },
    ],
    temperature: 0.2,
    max_tokens: 6000,
  };
  const r = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  const text = j.choices?.[0]?.message?.content ?? "";
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end < 0) throw new Error(`Tidak ada JSON array: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start, end + 1));
}

function sanitize(entry, expectedNames) {
  if (!entry || typeof entry.name !== "string" || !expectedNames.includes(entry.name)) return null;
  const seen = new Set();
  const symptoms = [];
  for (const item of Array.isArray(entry.symptoms) ? entry.symptoms : []) {
    const code = item && item.code;
    const level = item && item.level;
    if (!catalogByName.has(code) || !LEVELS.includes(level) || seen.has(code)) continue;
    seen.add(code);
    symptoms.push({ code, level });
  }
  if (symptoms.length < 3) return null;
  return { name: entry.name, symptoms };
}

(async () => {
  fs.writeFileSync(mapPath + ".bak", JSON.stringify(store, null, 2));
  const names = Object.keys(store.diseases);
  let changed = 0;
  let removedTotal = 0;
  let addedTotal = 0;
  let keptOriginal = 0;

  for (let i = 0; i < names.length; i += BATCH_SIZE) {
    const batchNames = names.slice(i, i + BATCH_SIZE);
    const entries = batchNames.map((n) => ({ name: n, symptoms: store.diseases[n] }));
    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      try {
        const arr = await callBatch(entries);
        for (const raw of arr) {
          const cleaned = sanitize(raw, batchNames);
          if (!cleaned) continue;
          const before = store.diseases[cleaned.name];
          const beforeCodes = new Set(before.map((s) => s.code));
          const afterCodes = new Set(cleaned.symptoms.map((s) => s.code));
          const removed = [...beforeCodes].filter((c) => !afterCodes.has(c));
          const added = [...afterCodes].filter((c) => !beforeCodes.has(c));
          if (removed.length || added.length) {
            changed++;
            removedTotal += removed.length;
            addedTotal += added.length;
          }
          store.diseases[cleaned.name] = cleaned.symptoms;
        }
        if (arr.length < batchNames.length) keptOriginal += batchNames.length - arr.length;
        done = true;
        fs.writeFileSync(mapPath, JSON.stringify(store, null, 2));
        console.log(`[batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(names.length / BATCH_SIZE)}] OK`);
      } catch (e) {
        console.error(`[batch ${Math.floor(i / BATCH_SIZE) + 1}] attempt ${attempt} gagal: ${e.message}`);
        await new Promise((r) => setTimeout(r, 2500 * attempt));
      }
    }
    if (!done) console.error(`[batch ${Math.floor(i / BATCH_SIZE) + 1}] GAGAL, entri lama dipertahankan`);
  }

  const counts = Object.values(store.diseases).map((s) => s.length);
  const used = new Set(Object.values(store.diseases).flat().map((s) => s.code));
  const unused = catalog.symptoms.filter((s) => !used.has(s.name)).map((s) => s.name);
  store.reviewed_at = new Date().toISOString();
  fs.writeFileSync(mapPath, JSON.stringify(store, null, 2));

  console.log("\n=== Laporan QC ===");
  console.log(`Penyakit diperiksa : ${names.length}`);
  console.log(`Entri berubah      : ${changed}`);
  console.log(`Gejala dibuang     : ${removedTotal}`);
  console.log(`Gejala ditambah    : ${addedTotal}`);
  console.log(`Batch tak lengkap  : ${keptOriginal}`);
  console.log(`Gejala per penyakit: min ${Math.min(...counts)}, rata-rata ${(counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1)}, maks ${Math.max(...counts)}`);
  console.log(`Gejala tak terpakai: ${unused.length ? unused.join(", ") : "(tidak ada)"}`);
  console.log(`Total relasi       : ${counts.reduce((a, b) => a + b, 0)}`);
})();
