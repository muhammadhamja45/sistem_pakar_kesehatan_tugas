/* ============================================================================
   Aplikasi Kesehatan — expert-system.js
   Mesin inferensi: Rule-Based Expert System + Forward Chaining + Weighted
   Certainty Factor, dengan penyesuaian faktor profil pasien.

   Alur: fakta (gejala terpilih) -> cocokkan kondisi setiap rule -> hitung
   kecocokan berbobot -> sesuaikan dengan profil pasien -> ranking penyakit.
   ============================================================================ */

(function () {
  "use strict";

  var FALLBACK_CFG = {
    ENGINE: { VERSION: "1.0.0", TOP_N: 5, MIN_COVERAGE: 0.08, MAX_RANKED: 3, EVIDENCE_REF: 2 },
    RED_FLAG_KEYWORDS: [
      "difficulty breathing",
      "sesak napas",
      "nyeri dada",
      "perdarahan",
      "kejang",
      "pingsan",
    ],
  };

  var CFG = (typeof window !== "undefined" && window.APP_CONFIG) || FALLBACK_CFG;
  var ENGINE_CFG = (CFG.ENGINE || FALLBACK_CFG.ENGINE);
  var EVIDENCE_REF = ENGINE_CFG.EVIDENCE_REF || 2;
  var RED_FLAG_KEYWORDS = CFG.RED_FLAG_KEYWORDS || FALLBACK_CFG.RED_FLAG_KEYWORDS;

  function toNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    var n = Number(value);
    return isNaN(n) ? null : n;
  }

  function round(value, digits) {
    var f = Math.pow(10, digits || 2);
    return Math.round(value * f) / f;
  }

  function gaussianLikelihood(x, mean, std) {
    var s = std && std > 0 ? std : 15;
    var z = (x - mean) / s;
    return Math.exp(-0.5 * z * z);
  }

  function normalizePatient(patient) {
    var p = patient || {};
    var gender = String(p.gender || "").toLowerCase();
    return {
      age: toNumber(p.age),
      gender: gender === "male" || gender === "female" ? gender : null,
      weight: toNumber(p.weight),
      height: toNumber(p.height),
      blood_pressure: p.blood_pressure || null,
      cholesterol: p.cholesterol || null,
    };
  }

  function distributionFactor(dist, category, options) {
    if (!category || !dist) return { factor: 1, share: null };
    var total = 0;
    var keys = Object.keys(dist);
    keys.forEach(function (k) {
      total += toNumber(dist[k]) || 0;
    });
    if (!total) return { factor: 1, share: null };
    var count = toNumber(dist[category]) || 0;
    var share = (count + 1) / (total + (options || keys.length));
    var factor = 0.95 + 0.05 * Math.min(1, share * (options || keys.length));
    return { factor: factor, share: share };
  }

  function priorFor(disease, patient) {
    var stats = disease.profile_stats || {};
    var factor = 1;
    var notes = [];

    if (patient.age !== null && stats.age && stats.age.mean) {
      var lik = gaussianLikelihood(patient.age, stats.age.mean, stats.age.std);
      var ageFactor = 0.85 + 0.15 * lik;
      factor *= ageFactor;
      if (ageFactor < 0.9) {
        notes.push(
          "Usia " + patient.age + " tahun kurang khas untuk pola penyakit ini (rata-rata dataset sekitar " +
            Math.round(stats.age.mean) + " tahun)."
        );
      }
    }

    if (patient.gender && stats.gender) {
      var male = toNumber(stats.gender.Male) || 0;
      var female = toNumber(stats.gender.Female) || 0;
      var total = male + female;
      if (total > 0) {
        var share = patient.gender === "male" ? (male + 1) / (total + 2) : (female + 1) / (total + 2);
        factor *= 0.9 + 0.1 * Math.min(1, share * 2);
      }
    }

    var bp = distributionFactor(stats.bp, patient.blood_pressure, 3);
    if (bp.share !== null) factor *= bp.factor;

    var chol = distributionFactor(stats.chol, patient.cholesterol, 3);
    if (chol.share !== null) factor *= chol.factor;

    return { factor: factor, notes: notes };
  }

  function buildTrace(candidate, patient) {
    var trace = [];
    var ruleName = candidate.rule ? candidate.rule.name : "(tanpa rule)";
    trace.push(
      "Rule " + ruleName + " — " + candidate.matched.length + " dari " + candidate.total_conditions +
        " kondisi terpenuhi (bobot " + round(candidate.matched_weight, 2) + " dari " + round(candidate.total_weight, 2) + ")."
    );
    trace.push(
      "Gejala cocok: " +
        (candidate.matched.length
          ? candidate.matched
              .map(function (m) {
                return m.name_local + " (" + round(m.weight, 2) + ")";
              })
              .join(", ")
          : "—")
    );
    trace.push(
      "Belum dipilih: " +
        (candidate.missing.length
          ? candidate.missing
              .map(function (m) {
                return m.name_local + " (" + round(m.weight, 2) + ")";
              })
              .join(", ")
          : "—")
    );
    trace.push(
      "Faktor kekuatan bukti: " + round(candidate.evidence_factor, 3) +
        " (total bobot gejala cocok " + round(candidate.matched_weight, 2) + ")."
    );
    trace.push(
      "Faktor profil pasien: " + round(candidate.prior_factor, 3) + " (usia, jenis kelamin, dan profil dataset bila tersedia)."
    );
    trace.push(
      "Skor akhir = kecocokan rule " + round(candidate.coverage * 100, 1) + "% × bukti " +
        round(candidate.evidence_factor * 100, 1) + "% × profil " + round(candidate.prior_factor * 100, 1) + "% = " +
        round(candidate.score * 100, 1) + "%."
    );
    candidate.prior_notes.forEach(function (note) {
      trace.push(note);
    });
    return trace;
  }

  function detectRedFlags(symptomById, selectedSymptomIds) {
    var flags = [];
    (selectedSymptomIds || []).forEach(function (id) {
      var s = symptomById[String(id)] || symptomById[id];
      if (!s) return;
      var name = String(s.name || "").toLowerCase();
      var local = String(s.name_local || "").toLowerCase();
      var hit = RED_FLAG_KEYWORDS.some(function (kw) {
        return name.indexOf(kw) !== -1 || local.indexOf(kw) !== -1;
      });
      if (hit) flags.push(s.name_local || s.name);
    });
    return flags;
  }

  function run(input) {
    var opts = input || {};
    var kb = opts.kb || {};
    var patient = normalizePatient(opts.patient);
    var selected = (opts.selectedSymptomIds || []).map(String);

    var facts = {};
    selected.forEach(function (id) {
      facts[id] = true;
    });

    var symptomById = {};
    (kb.symptoms || []).forEach(function (s) {
      symptomById[String(s.id)] = s;
    });

    var diseaseById = {};
    (kb.diseases || []).forEach(function (d) {
      diseaseById[String(d.id)] = d;
    });

    var relationsByDisease = {};
    (kb.relations || []).forEach(function (r) {
      var key = String(r.disease_id);
      if (!relationsByDisease[key]) relationsByDisease[key] = [];
      relationsByDisease[key].push(r);
    });

    var rulesByDisease = {};
    (kb.rules || []).forEach(function (r) {
      rulesByDisease[String(r.disease_id)] = r;
    });

    var candidates = [];

    Object.keys(diseaseById).forEach(function (diseaseKey) {
      var disease = diseaseById[diseaseKey];
      var rule = rulesByDisease[diseaseKey] || null;
      var conditions =
        rule && rule.rule_conditions && rule.rule_conditions.length
          ? rule.rule_conditions
          : relationsByDisease[diseaseKey] || [];
      if (!conditions.length) return;

      var matched = [];
      var missing = [];
      var totalWeight = 0;
      var matchedWeight = 0;

      conditions.forEach(function (condition) {
        var weight = toNumber(condition.weight);
        if (weight === null || weight < 0) weight = 0;
        totalWeight += weight;
        var symptom =
          symptomById[String(condition.symptom_id)] || condition.symptoms || null;
        var entry = {
          symptom_id: condition.symptom_id,
          name: (symptom && symptom.name) || "Gejala",
          name_local: (symptom && (symptom.name_local || symptom.name)) || "Gejala",
          icon: (symptom && symptom.icon) || null,
          weight: weight,
        };
        if (facts[String(condition.symptom_id)]) {
          matched.push(entry);
          matchedWeight += weight;
        } else {
          missing.push(entry);
        }
      });

      if (!matched.length) return;

      var coverage = totalWeight > 0 ? matchedWeight / totalWeight : 0;
      var evidenceFactor = 0.45 + 0.55 * Math.min(1, matchedWeight / EVIDENCE_REF);
      var prior = priorFor(disease, patient);
      var score = coverage * evidenceFactor * prior.factor;

      candidates.push({
        disease_id: disease.id,
        disease_name: disease.name,
        category: disease.category || null,
        description: disease.description || null,
        prevention: disease.prevention || null,
        score: score,
        coverage: coverage,
        evidence_factor: evidenceFactor,
        prior_factor: prior.factor,
        prior_notes: prior.notes,
        matched_weight: matchedWeight,
        total_weight: totalWeight,
        total_conditions: conditions.length,
        matched: matched.sort(function (a, b) {
          return b.weight - a.weight;
        }),
        missing: missing.sort(function (a, b) {
          return b.weight - a.weight;
        }),
        rule: rule
          ? { id: rule.id, name: rule.rule_name, priority: rule.priority }
          : null,
      });
    });

    candidates.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.coverage !== a.coverage) return b.coverage - a.coverage;
      var pa = a.rule ? a.rule.priority || 999 : 999;
      var pb = b.rule ? b.rule.priority || 999 : 999;
      if (pa !== pb) return pa - pb;
      return a.disease_name.localeCompare(b.disease_name);
    });

    var filtered = candidates.filter(function (c) {
      return c.coverage >= ENGINE_CFG.MIN_COVERAGE;
    });
    if (!filtered.length && candidates.length) filtered = [candidates[0]];

    var topScore = filtered.length ? filtered[0].score : 0;
    var results = filtered.slice(0, ENGINE_CFG.TOP_N).map(function (c) {
      var copy = Object.assign({}, c);
      copy.confidence = Math.min(100, round(c.score * 100, 1));
      copy.relative = topScore > 0 ? round((c.score / topScore) * 100, 1) : 0;
      copy.trace = buildTrace(copy, patient);
      copy.summary =
        c.matched.length + " dari " + c.total_conditions + " gejala pada rule ini cocok dengan yang Anda pilih";
      return copy;
    });

    var selectedSymptoms = (opts.selectedSymptomIds || []).map(function (id) {
      var s = symptomById[String(id)];
      return s ? { id: s.id, name: s.name, name_local: s.name_local || s.name, icon: s.icon || null } : null;
    }).filter(Boolean);

    return {
      engine: "rule-based-forward-chaining-weighted-cf",
      version: ENGINE_CFG.VERSION,
      ran_at: new Date().toISOString(),
      patient: patient,
      selected_symptom_ids: selected,
      selected_symptoms: selectedSymptoms,
      red_flags: detectRedFlags(symptomById, opts.selectedSymptomIds || []),
      results: results,
      ranked: results.slice(0, ENGINE_CFG.MAX_RANKED || 3),
      candidates_total: candidates.length,
      top_score: round(topScore * 100, 1),
    };
  }

  var api = {
    run: run,
    gaussianLikelihood: gaussianLikelihood,
    priorFor: priorFor,
  };

  if (typeof window !== "undefined") window.ExpertSystem = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
