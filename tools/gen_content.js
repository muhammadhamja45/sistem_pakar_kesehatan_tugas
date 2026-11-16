// Dev tool (one-time build step): asks DeepSeek to generate Indonesian educational
// descriptions/categories/prevention for each disease in dataset/clean.json.
// Output: dataset/content.json. Not part of the web app.
const fs = require("fs");
const path = require("path");

const API_KEY = process.env.DS_API_KEY;
if (!API_KEY) { console.error("DS_API_KEY env var is required"); process.exit(1); }

const clean = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "dataset", "clean.json"), "utf8"));
const outPath = path.join(__dirname, "..", "dataset", "content.json");
const content = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, "utf8")) : {};

const CATEGORIES = [
  "Infeksi & Penyakit Menular", "Saluran Pernapasan", "Kardiovaskular", "Pencernaan & Hati",
  "Ginjal & Saluran Kemih", "Endokrin & Metabolik", "Neurologis", "Kesehatan Mental",
  "Muskuloskeletal", "Kulit", "Mata & THT", "Kanker & Onkologi", "Autoimun",
  "Genetik & Kelainan Bawaan", "Darah", "Lainnya",
];

const todo = clean.diseases.filter(d => !content[d.name]).map(d => d.name);
console.log(`Total: ${clean.diseases.length}, sudah ada: ${clean.diseases.length - todo.length}, tersisa: ${todo.length}`);

const SYSTEM = `Anda membantu menyiapkan data edukatif untuk aplikasi sistem pakar kesehatan (bukan diagnosis medis).
Untuk setiap penyakit yang diberikan, buat data dalam Bahasa Indonesia:
- description: 2-3 kalimat, edukatif, faktual umum, TIDAK boleh mengklaim diagnosis pasti.
- category: PERSIS salah satu dari: ${CATEGORIES.join(" | ")}
- prevention: 1-2 kalimat saran pencegahan/penanganan umum yang praktis.
Balas HANYA berupa JSON array valid tanpa markdown fence, format:
[{"name":"<persis nama dari daftar>","description":"...","category":"...","prevention":"..."}]
Jumlah objek harus persis sama dengan jumlah penyakit yang diminta. Jangan menambah atau mengurangi.`;

async function callBatch(names) {
  const body = {
    model: "deepseek-flash",
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Buat data untuk penyakit berikut:\n${names.map((n, i) => `${i + 1}. ${n}`).join("\n")}` },
    ],
    temperature: 0.3,
    max_tokens: 8000,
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
  if (start < 0 || end < 0) throw new Error(`No JSON array in response: ${text.slice(0, 200)}`);
  return JSON.parse(text.slice(start, end + 1));
}

(async () => {
  const BATCH = 12;
  for (let i = 0; i < todo.length; i += BATCH) {
    const names = todo.slice(i, i + BATCH);
    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      try {
        const arr = await callBatch(names);
        for (const item of arr) {
          if (item && typeof item.name === "string" && names.includes(item.name)) {
            content[item.name] = {
              description: String(item.description || "").trim(),
              category: CATEGORIES.includes(item.category) ? item.category : "Lainnya",
              prevention: String(item.prevention || "").trim(),
            };
          }
        }
        done = true;
        fs.writeFileSync(outPath, JSON.stringify(content, null, 2));
        console.log(`[batch ${i / BATCH + 1}] OK, total tersimpan: ${Object.keys(content).length}`);
      } catch (e) {
        console.error(`[batch ${i / BATCH + 1}] attempt ${attempt} gagal: ${e.message}`);
        await new Promise(r => setTimeout(r, 3000 * attempt));
      }
    }
    if (!done) console.error(`[batch ${i / BATCH + 1}] GAGAL TOTAL, dilewati`);
  }
  const missing = clean.diseases.filter(d => !content[d.name]).map(d => d.name);
  console.log("Selesai. Missing:", missing.length ? missing : "(none)");
})();
