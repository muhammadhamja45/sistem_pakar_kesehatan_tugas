// Modul bersama: menggabungkan bobot empiris dataset (4 gejala asli) dengan
// pemetaan gejala terkurasi (dataset/symptoms.json + dataset/symptom_map.json).
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "dataset");
const LEVEL_WEIGHTS = { utama: 0.85, sering: 0.65, kadang: 0.45 };
const DATASET_SYMPTOMS = ["Fever", "Cough", "Fatigue", "Difficulty Breathing"];

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8"));
}

function buildKb() {
  const clean = readJson("clean.json");
  const catalog = readJson("symptoms.json");
  const map = readJson("symptom_map.json");

  const catalogNames = new Set(catalog.symptoms.map((s) => s.name));
  const missingInCatalog = [];

  const diseases = clean.diseases.map((d) => {
    const merged = new Map();

    d.symptoms.forEach((s) => {
      merged.set(s.name, { name: s.name, weight: Number(s.weight), source: "dataset" });
    });

    (map.diseases[d.name] || []).forEach((entry) => {
      if (merged.has(entry.code)) return;
      if (!catalogNames.has(entry.code)) {
        missingInCatalog.push(`${d.name}: ${entry.code}`);
        return;
      }
      merged.set(entry.code, { name: entry.code, weight: LEVEL_WEIGHTS[entry.level], source: "map" });
    });

    return {
      name: d.name,
      profile_stats: d.profile_stats,
      symptoms: [...merged.values()].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name)),
    };
  });

  const used = new Set(diseases.flatMap((d) => d.symptoms.map((s) => s.name)));
  const unusedSymptoms = catalog.symptoms.filter((s) => !used.has(s.name)).map((s) => s.name);

  return {
    catalog: catalog.symptoms,
    level_weights: LEVEL_WEIGHTS,
    dataset_symptoms: DATASET_SYMPTOMS,
    diseases,
    stats: {
      symptoms: catalog.symptoms.length,
      diseases: diseases.length,
      relations: diseases.reduce((a, d) => a + d.symptoms.length, 0),
      unusedSymptoms,
      missingInCatalog,
    },
  };
}

module.exports = { buildKb, LEVEL_WEIGHTS, DATASET_SYMPTOMS };
