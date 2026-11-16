// Dev tool: parse, clean and normalize the Kaggle dataset into dataset/clean.json
// (source of truth for supabase/02_seed_dataset.sql). Not part of the web app.
const fs = require("fs");
const path = require("path");

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length > 1);
}

const csvPath = path.join(__dirname, "..", "dataset", "Disease_symptom_and_patient_profile_dataset.csv");
const raw = fs.readFileSync(csvPath, "utf8");
const rowsAll = parseCSV(raw);
const header = rowsAll[0].map(h => h.trim());
console.log("Header:", header.join(" | "));
console.log("Rows parsed:", rowsAll.length - 1, "(expected 349)");

// --- Cleaning: normalize truncated names + merge duplicates ---
const NAME_MAP = {
  "Chronic Obstructive Pulmonary...": "Chronic Obstructive Pulmonary Disease (COPD)",
  "Myocardial Infarction (Heart...": "Myocardial Infarction (Heart Attack)",
  "Systemic Lupus Erythematosus...": "Systemic Lupus Erythematosus (SLE)",
  "Obsessive-Compulsive Disorde...": "Obsessive-Compulsive Disorder (OCD)",
  "Eating Disorders (Anorexia,...": "Eating Disorders (Anorexia, Bulimia, Binge Eating)",
  "Urinary Tract Infection (UTI)": "Urinary Tract Infection",
};
const clean = arr => arr.map(x => x.trim()).join(" ").replace(/\s+/g, " ");

const rows = [];
const invalid = [];
for (const r of rowsAll.slice(1)) {
  if (r.length !== header.length) { invalid.push(r.join(",")); continue; }
  const o = {};
  header.forEach((h, i) => (o[h] = clean([r[i]])));
  o.Disease = NAME_MAP[o.Disease] || o.Disease;
  const bool = v => (v === "Yes" ? 1 : v === "No" ? 0 : null);
  for (const s of ["Fever", "Cough", "Fatigue", "Difficulty Breathing"]) o[s] = bool(o[s]);
  o.Age = Number(o.Age);
  rows.push(o);
}
console.log("Valid rows:", rows.length, "| Invalid:", invalid.length, invalid);

// --- Merge duplicate disease names after mapping ---
const grouped = new Map();
for (const r of rows) {
  if (!grouped.has(r.Disease)) grouped.set(r.Disease, []);
  grouped.get(r.Disease).push(r);
}

const SYMPTOMS = [
  { name: "Fever", name_local: "Demam", category: "Umum", icon: "🤒", description: "Peningkatan suhu tubuh di atas normal (umumnya ≥ 38°C) yang sering menjadi tanda respons tubuh terhadap infeksi atau peradangan. Demam dapat disertai menggigil, berkeringat, dan tidak enak badan." },
  { name: "Cough", name_local: "Batuk", category: "Pernapasan", icon: "😷", description: "Refleks alami saluran napas untuk mengeluarkan lendir atau iritan dari tenggorokan dan paru-paru. Batuk dapat bersifat kering maupun berdahak dan bisa menandakan gangguan ringan hingga berat." },
  { name: "Fatigue", name_local: "Kelelahan", category: "Umum", icon: "😴", description: "Perasaan lelah, lemah, atau kurang energi yang berkepanjangan dan tidak membaik dengan istirahat biasa. Kelelahan dapat menyertai banyak kondisi, mulai dari infeksi hingga gangguan metabolik." },
  { name: "Difficulty Breathing", name_local: "Sesak Napas", category: "Pernapasan", icon: "😮‍💨", description: "Sensasi sulit bernapas, napas pendek, atau dada terasa sesak. Gejala ini perlu perhatian serius; jika berat atau memburuk dengan cepat, segera cari bantuan medis." },
];

const OPTS = ["Low", "Normal", "High"];
const outcomeOpts = ["Positive", "Negative"];
const LAPLACE = 1;

function pYes(items, key) {
  const n = items.length;
  const yes = items.filter(r => r[key] === 1).length;
  return { n, yes, p: (yes + LAPLACE) / (n + 2 * LAPLACE) };
}
function dist(items, key, options) {
  const n = items.length;
  const out = {};
  for (const o of options) out[o] = (items.filter(r => r[key] === o).length + LAPLACE) / (n + options.length * LAPLACE);
  return out;
}
function distCount(items, key, options) {
  const out = {};
  for (const o of options) out[o] = items.filter(r => r[key] === o).length;
  return out;
}

const diseases = [];
for (const [name, items] of [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const n = items.length;
  const syms = {};
  for (const s of SYMPTOMS) syms[s.name] = pYes(items, s.name);
  const ages = items.map(r => r.Age).filter(x => !Number.isNaN(x));
  const mean = ages.reduce((a, b) => a + b, 0) / (ages.length || 1);
  const variance = ages.reduce((a, b) => a + (b - mean) ** 2, 0) / (ages.length || 1);
  const std = Math.sqrt(variance) || 15;
  diseases.push({
    name,
    n,
    symptom_stats: Object.fromEntries(SYMPTOMS.map(s => [s.name, { n, yes: syms[s.name].yes, p: +syms[s.name].p.toFixed(4) }])),
    profile_stats: {
      n,
      age: { mean: +mean.toFixed(1), std: +std.toFixed(1), min: Math.min(...ages), max: Math.max(...ages) },
      gender: distCount(items, "Gender", ["Male", "Female"]),
      bp: distCount(items, "Blood Pressure", OPTS),
      chol: distCount(items, "Cholesterol Level", OPTS),
      outcome: distCount(items, "Outcome Variable", outcomeOpts),
    },
    bp_dist: dist(items, "Blood Pressure", OPTS),
    chol_dist: dist(items, "Cholesterol Level", OPTS),
    gender_ratio: distCount(items, "Gender", ["Male", "Female"]).Male / n,
  });
}

// Threshold rules for the knowledge base
for (const d of diseases) {
  d.symptoms = SYMPTOMS.map(s => {
    const st = d.symptom_stats[s.name];
    return { name: s.name, weight: +st.p.toFixed(2), core: st.p >= 0.6, yes: st.yes, n: st.n };
  }).filter(s => s.weight >= 0.5);
  d.core = d.symptoms.filter(s => s.core);
  if (d.core.length === 0 && d.symptoms.length) d.core = [d.symptoms.slice().sort((a, b) => b.weight - a.weight)[0]];
}

const out = {
  generated_at: new Date().toISOString(),
  source: "Kaggle: uom190346a/disease-symptoms-and-patient-profile-dataset (mirror: github.com/Hyrlos)",
  rows: rows.length,
  diseases_total: diseases.length,
  symptoms_total: SYMPTOMS.length,
  symptoms: SYMPTOMS,
  diseases,
};
fs.writeFileSync(path.join(__dirname, "..", "dataset", "clean.json"), JSON.stringify(out, null, 2));
console.log(`\nWrote dataset/clean.json: ${diseases.length} diseases, ${SYMPTOMS.length} symptoms`);
console.log("Diseases with no symptoms stored:", diseases.filter(d => d.symptoms.length === 0).map(d => d.name));
