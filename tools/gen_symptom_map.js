// Dev tool: memetakan gejala khas untuk setiap penyakit memakai DeepSeek,
// dibatasi pada katalog gejala terkurasi (dataset/symptoms.json).
// Output: dataset/symptom_map.json (dipakai tools/gen_seed.js).
// Run: DS_API_KEY=sk-... node tools/gen_symptom_map.js
const fs = require("fs");
const path = require("path");

const API_KEY = process.env.DS_API_KEY;
if (!API_KEY) {
  console.error("DS_API_KEY env var is required");
  process.exit(1);
}

const DATA_DIR = path.join(__dirname, "..", "dataset");
const catalog = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "symptoms.json"), "utf8"));
const clean = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "clean.json"), "utf8"));
const outPath = path.join(DATA_DIR, "symptom_map.json");

const LEVEL_WEIGHTS = { utama: 0.85, sering: 0.65, kadang: 0.45 };
const BATCH_SIZE = 6;
const MODEL = "deepseek-chat";

const catalogByName = new Map(catalog.symptoms.map((s) => [s.name, s]));
const catalogLines = catalog.symptoms.map((s) => `${s.name} | ${s.name_local} | ${s.category}`).join("\n");

const store = fs.existsSync(outPath)
  ? JSON.parse(fs.readFileSync(outPath, "utf8"))
  : { generated_at: null, model: MODEL, level_weights: LEVEL_WEIGHTS, diseases: {} };

const validation = { unknown_codes: [], invalid_levels: 0, too_few: [], done: 0 };

const SYSTEM = `Anda membantu membangun basis pengetahuan sistem pakar kesehatan yang bersifat EDUKATIF.

Tugas: untuk setiap penyakit yang diberikan, pilih 4 sampai 7 gejala KHAS yang paling relevan untuk penyakit tersebut.

ATURAN:
- Gejala HARUS dipilih HANYA dari daftar katalog berikut (pakai kolom "Code" persis, huruf besar-kecil sama):
${catalogLines}
- Tentukan tingkat gejala: "utama" (hampir selalu muncul), "sering" (umum muncul), "kadang" (mungkin muncul pada sebagian kasus).
- Pilih gejala yang membedakan/bermakna untuk penyakit itu; jangan asal pilih gejala umum saja.
- Jangan mengarang gejala di luar katalog.
- Balas HANYA JSON array valid tanpa markdown fence, format:
[{"name":"<persis nama penyakit dari daftar>","symptoms":[{"code":"<Code dari katalog>","level":"utama|sering|kadang"}]}]
Jumlah objek harus persis sama dengan jumlah penyakit yang diminta.`;

async function callBatch(names) {
  const body = {
    model: MODEL,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `Pilih gejala khas untuk penyakit berikut:\n${names.map((n, i) => `${i + 1}. ${n}`).join("\n")}`,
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

function validateEntry(entry, expectedNames) {
  if (!entry || typeof entry.name !== "string" || !expectedNames.includes(entry.name)) return null;
  const seen = new Set();
  const symptoms = [];
  for (const item of Array.isArray(entry.symptoms) ? entry.symptoms : []) {
    const code = item && item.code;
    const level = item && item.level;
    if (!catalogByName.has(code)) {
      if (code) validation.unknown_codes.push(`${entry.name}: ${code}`);
      continue;
    }
    if (!LEVEL_WEIGHTS[level]) {
      validation.invalid_levels++;
      continue;
    }
    if (seen.has(code)) continue;
    seen.add(code);
    symptoms.push({ code, level });
  }
  if (symptoms.length < 3) return null;
  return { name: entry.name, symptoms };
}

(async () => {
  const allDiseases = clean.diseases.map((d) => d.name);
  const todo = allDiseases.filter((n) => !store.diseases[n]);
  console.log(`Total penyakit: ${allDiseases.length}, sudah ada: ${allDiseases.length - todo.length}, tersisa: ${todo.length}`);

  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const names = todo.slice(i, i + BATCH_SIZE);
    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      try {
        const arr = await callBatch(names);
        let added = 0;
        for (const entry of arr) {
          const cleanEntry = validateEntry(entry, names);
          if (cleanEntry) {
            store.diseases[cleanEntry.name] = cleanEntry.symptoms;
            added++;
          }
        }
        if (added === 0) throw new Error("tidak ada entri valid");
        store.generated_at = new Date().toISOString();
        fs.writeFileSync(outPath, JSON.stringify(store, null, 2));
        done = true;
        console.log(`[batch ${Math.floor(i / BATCH_SIZE) + 1}] OK — ${added}/${names.length} penyakit (total tersimpan: ${Object.keys(store.diseases).length})`);
      } catch (e) {
        console.error(`[batch ${Math.floor(i / BATCH_SIZE) + 1}] attempt ${attempt} gagal: ${e.message}`);
        await new Promise((r) => setTimeout(r, 2500 * attempt));
      }
    }
    if (!done) console.error(`[batch ${Math.floor(i / BATCH_SIZE) + 1}] GAGAL TOTAL, dilewati: ${names.join(", ")}`);
  }

  const missing = allDiseases.filter((n) => !store.diseases[n]);
  const tooFew = Object.entries(store.diseases).filter(([, syms]) => syms.length < 3).map(([n]) => n);
  const used = new Set(Object.values(store.diseases).flat().map((s) => s.code));
  const unusedSymptoms = catalog.symptoms.filter((s) => !used.has(s.name)).map((s) => s.name);

  const counts = Object.values(store.diseases).map((s) => s.length);
  console.log("\n=== Laporan ===");
  console.log(`Penyakit terpetakan : ${Object.keys(store.diseases).length}/${allDiseases.length}`);
  console.log(`Penyakit belum ada  : ${missing.length ? missing.join(", ") : "(tidak ada)"}`);
  console.log(`Entri <3 gejala     : ${tooFew.length ? tooFew.join(", ") : "(tidak ada)"}`);
  console.log(`Kode tak dikenal    : ${validation.unknown_codes.length ? validation.unknown_codes.slice(0, 10).join("; ") : "(tidak ada)"}`);
  console.log(`Level tidak valid   : ${validation.invalid_levels}`);
  console.log(`Gejala per penyakit : min ${Math.min(...counts)}, rata-rata ${(counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1)}, maks ${Math.max(...counts)}`);
  console.log(`Gejala tak terpakai : ${unusedSymptoms.length} (${unusedSymptoms.slice(0, 12).join(", ")}${unusedSymptoms.length > 12 ? ", …" : ""})`);
})();
