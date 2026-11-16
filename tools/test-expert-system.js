// Dev tool: unit test mesin sistem pakar memakai basis pengetahuan gabungan
// (dataset empiris + katalog/pemetaan gejala terkurasi).
// Run: node tools/test-expert-system.js
const path = require("path");
const { buildKb } = require("./kb_source");
const engine = require(path.join(__dirname, "..", "js", "expert-system.js"));

let passed = 0;
let failed = 0;

function check(label, condition, extra) {
  if (condition) {
    passed++;
    console.log("  PASS  " + label);
  } else {
    failed++;
    console.log("  FAIL  " + label + (extra ? "  -> " + extra : ""));
  }
}

const kbSource = buildKb();

const kb = {
  diseases: kbSource.diseases.map((d) => ({ id: d.name, name: d.name, profile_stats: d.profile_stats })),
  symptoms: kbSource.catalog.map((s) => ({ id: s.name, name: s.name, name_local: s.name_local, icon: s.icon })),
  relations: kbSource.diseases.flatMap((d) =>
    d.symptoms.map((s) => ({ disease_id: d.name, symptom_id: s.name, weight: s.weight }))
  ),
  rules: kbSource.diseases.map((d, i) => ({
    id: "rule-" + i,
    disease_id: d.name,
    rule_name: "RULE-" + String(i + 1).padStart(3, "0"),
    priority: i + 1,
    rule_conditions: d.symptoms.map((s) => ({ symptom_id: s.name, weight: s.weight })),
  })),
};

console.log("\n== Basis pengetahuan ==");
console.log(`  penyakit: ${kbSource.stats.diseases}, gejala: ${kbSource.stats.symptoms}, relasi: ${kbSource.stats.relations}`);
console.log(`  relasi per penyakit: min ${Math.min(...kbSource.diseases.map((d) => d.symptoms.length))}, rata-rata ${(kbSource.stats.relations / kbSource.stats.diseases).toFixed(1)}`);

console.log("\n== Kasus 1: demam + batuk + kelelahan ==");
const r1 = engine.run({
  kb,
  patient: { age: 35, gender: "male" },
  selectedSymptomIds: ["Fever", "Cough", "Fatigue"],
});
r1.results.slice(0, 3).forEach((r, i) => {
  console.log(`   ${i + 1}. ${r.disease_name} — ${r.confidence}% (coverage ${(r.coverage * 100).toFixed(1)}%, matched ${r.matched.length}/${r.total_conditions})`);
});
check("ada hasil", r1.results.length > 0);
check("maksimal 5 kandidat", r1.results.length <= 5);
check("ranking max 3", r1.ranked.length <= 3);
check("urut menurun", r1.results.every((r, i, a) => i === 0 || a[i - 1].confidence >= r.confidence));
check("confidence 0-100", r1.results.every((r) => r.confidence >= 0 && r.confidence <= 100));
check("top-1 punya trace", Array.isArray(r1.results[0].trace) && r1.results[0].trace.length > 0);
check("red flag tidak muncul", r1.red_flags.length === 0);

console.log("\n== Kasus 2: gejala pernapasan khas (demam + batuk + sesak napas + mengi) ==");
const r2 = engine.run({
  kb,
  patient: { age: 40, gender: "female" },
  selectedSymptomIds: ["Fever", "Cough", "Difficulty Breathing", "Wheezing"],
});
r2.results.slice(0, 5).forEach((r, i) => {
  console.log(`   ${i + 1}. ${r.disease_name} — ${r.confidence}% (matched ${r.matched.length}/${r.total_conditions})`);
});
check("red flag terdeteksi (sesak napas)", r2.red_flags.some((f) => /sesak/i.test(f)));
check(
  "top-3 berisi penyakit saluran pernapasan",
  r2.results.slice(0, 3).some((r) => /Saluran Pernapasan|Pneumonia|Bronchitis|Asthma|Influenza|Common Cold|Tuberculosis|COPD/i.test(r.disease_name)),
  r2.results.slice(0, 3).map((r) => r.disease_name).join(", ")
);

console.log("\n== Kasus 3: gejala jantung (nyeri dada + jantung berdebar + keringat dingin) ==");
const r3 = engine.run({
  kb,
  patient: { age: 58, gender: "male" },
  selectedSymptomIds: ["Chest Pain", "Palpitations", "Cold Sweat"],
});
r3.results.slice(0, 4).forEach((r, i) => {
  console.log(`   ${i + 1}. ${r.disease_name} — ${r.confidence}% (matched ${r.matched.length}/${r.total_conditions})`);
});
check("red flag nyeri dada terdeteksi", r3.red_flags.some((f) => /nyeri dada/i.test(f)));
check(
  "top-3 berisi kondisi kardiovaskular",
  r3.results.slice(0, 3).some((r) => /Myocardial Infarction|Coronary Artery Disease|Hypertensive Heart Disease|Atherosclerosis|Angina|Heart/i.test(r.disease_name)),
  r3.results.slice(0, 3).map((r) => r.disease_name).join(", ")
);

console.log("\n== Kasus 4: gejala khas diabetes (sering haus + sering berkemih + kelelahan) ==");
const r4 = engine.run({
  kb,
  patient: { age: 48, gender: "male" },
  selectedSymptomIds: ["Excessive Thirst", "Frequent Urination", "Fatigue"],
});
r4.results.slice(0, 4).forEach((r, i) => {
  console.log(`   ${i + 1}. ${r.disease_name} — ${r.confidence}% (matched ${r.matched.length}/${r.total_conditions})`);
});
check(
  "top-3 berisi kondisi metabolik terkait gula darah",
  r4.results.slice(0, 3).some((r) => /Diabetes|Hyperglycemia|Hypoglycemia/i.test(r.disease_name)),
  r4.results.slice(0, 3).map((r) => r.disease_name).join(", ")
);

console.log("\n== Kasus 5: tanpa gejala ==");
const r5 = engine.run({ kb, patient: {}, selectedSymptomIds: [] });
check("tidak ada hasil", r5.results.length === 0);

console.log("\n== Kasus 6: faktor usia mengubah skor ==");
const young = engine.run({ kb, patient: { age: 25 }, selectedSymptomIds: ["Fever", "Cough"] });
const old = engine.run({ kb, patient: { age: 80 }, selectedSymptomIds: ["Fever", "Cough"] });
const youngMap = new Map(young.results.map((r) => [r.disease_name, r.confidence]));
const oldMap = new Map(old.results.map((r) => [r.disease_name, r.confidence]));
const commonDiseases = [...youngMap.keys()].filter((k) => oldMap.has(k));
const sampleDisease = kbSource.diseases.find((d) => d.name === "Pneumonia");
const priorYoung = engine.priorFor({ profile_stats: sampleDisease.profile_stats }, { age: 25 });
const priorOld = engine.priorFor({ profile_stats: sampleDisease.profile_stats }, { age: 80 });
check("faktor prior berubah menurut usia", priorYoung.factor !== priorOld.factor, `${priorYoung.factor} vs ${priorOld.factor}`);
check(
  "perbedaan terlihat pada hasil yang sama",
  commonDiseases.some((k) => youngMap.get(k) !== oldMap.get(k)) || commonDiseases.length === 0,
  `penyakit sama di kedua hasil: ${commonDiseases.length}`
);

console.log("\n== Kasus 7: determinisme & integritas ==");
const a = engine.run({ kb, patient: { age: 40, gender: "male" }, selectedSymptomIds: ["Cough", "Fatigue"] });
const b = engine.run({ kb, patient: { age: 40, gender: "male" }, selectedSymptomIds: ["Cough", "Fatigue"] });
check("hasil identik untuk input identik", JSON.stringify(a.results) === JSON.stringify(b.results));
check("matched + missing = total kondisi", r1.results.every((r) => r.matched.length + r.missing.length === r.total_conditions));
check("semua gejala terpilih dikenal", r2.selected_symptoms.length === 4);

console.log(`\nSelesai: ${passed} pass, ${failed} fail\n`);
process.exit(failed ? 1 : 0);
