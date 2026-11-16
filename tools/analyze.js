// Dev tool: quick stats for the Kaggle dataset (not part of the web app).
const fs = require("fs");
const path = require("path");

const csvPath = path.join(__dirname, "..", "dataset", "Disease_symptom_and_patient_profile_dataset.csv");
const lines = fs.readFileSync(csvPath, "utf8").split(/\r?\n/).filter(l => l.trim() !== "");
const header = lines[0].split(",");
const rows = lines.slice(1).map(l => {
  const cells = l.split(",");
  const o = {};
  header.forEach((h, i) => (o[h.trim()] = (cells[i] ?? "").trim()));
  return o;
});

const uniq = col => [...new Set(rows.map(r => r[col]))];
const countBy = col => rows.reduce((m, r) => ((m[r[col]] = (m[r[col]] || 0) + 1), m), {});

console.log("Rows:", rows.length);
console.log("Columns:", header.join(" | "));
console.log("\nDISEASE counts:");
console.log(countBy("Disease"));
console.log("\nUnique values:");
for (const c of ["Fever", "Cough", "Fatigue", "Difficulty Breathing", "Gender", "Blood Pressure", "Cholesterol Level", "Outcome Variable"]) {
  console.log(`  ${c}:`, uniq(c));
}
const nums = rows.map(r => Number(r.Age)).filter(n => !Number.isNaN(n));
console.log("\nAge: min", Math.min(...nums), "max", Math.max(...nums), "avg", (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));

console.log("\nSymptom probability per disease P(symptom=Yes|disease):");
const diseases = uniq("Disease").sort();
for (const d of diseases) {
  const dr = rows.filter(r => r.Disease === d);
  const p = s => (dr.filter(r => r[s] === "Yes").length / dr.length).toFixed(2);
  console.log(`  ${d} (n=${dr.length}): Fever=${p("Fever")} Cough=${p("Cough")} Fatigue=${p("Fatigue")} DiffBreath=${p("Difficulty Breathing")}`);
}

console.log("\nProfile stats per disease:");
for (const d of diseases) {
  const dr = rows.filter(r => r.Disease === d);
  const ages = dr.map(r => Number(r.Age));
  const g = dr.filter(r => r.Gender === "Male").length;
  const bp = dr.reduce((m, r) => ((m[r["Blood Pressure"]] = (m[r["Blood Pressure"]] || 0) + 1), m), {});
  const ch = dr.reduce((m, r) => ((m[r["Cholesterol Level"]] = (m[r["Cholesterol Level"]] || 0) + 1), m), {});
  console.log(`  ${d}: avgAge=${(ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1)} male=${g}/${dr.length} BP=${JSON.stringify(bp)} Chol=${JSON.stringify(ch)}`);
}
