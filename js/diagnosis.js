/* ============================================================================
   Aplikasi Kesehatan — diagnosis.js
   Wizard diagnosis 3 langkah: profil pasien -> pilih gejala -> hasil sistem
   pakar + analisis Gemini/DeepSeek + perbandingan + simpan riwayat.
   ============================================================================ */

(function () {
  "use strict";

  var PATIENT_KEY = "Aplikasi Kesehatan.patient";

  function emptyAIState() {
    return { status: "idle", text: "", error: null, model: null, at: null };
  }

  var state = {
    kb: null,
    patient: { age: null, gender: null, weight: null, height: null },
    engineResult: null,
    selected: new Set(),
    savedDiagnosis: null,
    saveError: null,
    ai: {
      gemini: emptyAIState(),
      deepseek: emptyAIState(),
    },
    step: 1,
    maxStep: 1,
  };

  var els = {};

  /* ------------------------------------------------------------------ steps */

  function gotoStep(n) {
    state.step = n;
    state.maxStep = Math.max(state.maxStep, n);

    document.querySelectorAll(".wizard-panel").forEach(function (panel, i) {
      panel.classList.toggle("active", i + 1 === n);
    });
    document.querySelectorAll(".wizard-step").forEach(function (btn) {
      var s = Number(btn.getAttribute("data-step"));
      btn.classList.toggle("active", s === n);
      btn.classList.toggle("done", s <= state.maxStep && s !== n);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ----------------------------------------------------------------- step 1 */

  function loadPatient() {
    try {
      var raw = localStorage.getItem(PATIENT_KEY);
      if (raw) state.patient = Object.assign(state.patient, JSON.parse(raw));
    } catch (e) {}
    var map = { age: "age", gender: "gender", weight: "weight", height: "height" };
    Object.keys(map).forEach(function (key) {
      var input = document.getElementById(map[key]);
      if (input && state.patient[key] !== null && state.patient[key] !== undefined) {
        input.value = state.patient[key];
      }
    });
  }

  function readPatient() {
    var age = document.getElementById("age").value;
    var gender = document.getElementById("gender").value;
    var weight = document.getElementById("weight").value;
    var height = document.getElementById("height").value;
    state.patient = {
      age: age ? Math.max(1, Math.min(120, Number(age))) : null,
      gender: gender || null,
      weight: weight ? Math.max(1, Math.min(400, Number(weight))) : null,
      height: height ? Math.max(30, Math.min(250, Number(height))) : null,
    };
    try {
      localStorage.setItem(PATIENT_KEY, JSON.stringify(state.patient));
    } catch (e) {}
  }

  /* ----------------------------------------------------------------- step 2 */

  function renderCategoryChips() {
    var categories = [];
    state.kb.symptoms.forEach(function (s) {
      if (s.category && categories.indexOf(s.category) === -1) categories.push(s.category);
    });
    categories.sort();
    els.categoryChips.innerHTML =
      '<button class="chip active" data-category="all" type="button">Semua kategori</button>' +
      categories
        .map(function (c) {
          return '<button class="chip" data-category="' + UI.escapeHtml(c) + '" type="button">' + UI.escapeHtml(c) + "</button>";
        })
        .join("");
  }

  function pickerState() {
    return {
      search: (els.search.value || "").trim().toLowerCase(),
      category: (els.categoryChips.querySelector(".chip.active") || {}).getAttribute
        ? els.categoryChips.querySelector(".chip.active").getAttribute("data-category")
        : "all",
      status: (els.statusChips.querySelector(".chip.active") || {}).getAttribute
        ? els.statusChips.querySelector(".chip.active").getAttribute("data-status")
        : "all",
    };
  }

  function renderPicker() {
    var f = pickerState();
    var list = state.kb.symptoms.filter(function (s) {
      if (f.category !== "all" && s.category !== f.category) return false;
      if (f.status === "selected" && !state.selected.has(s.id)) return false;
      if (f.status === "unselected" && state.selected.has(s.id)) return false;
      if (f.search) {
        var hay = (s.name + " " + (s.name_local || "") + " " + (s.category || "")).toLowerCase();
        if (hay.indexOf(f.search) === -1) return false;
      }
      return true;
    });

    if (!list.length) {
      els.grid.innerHTML = "";
      els.empty.innerHTML = UI.emptyState("search", "Tidak ada gejala yang cocok", "Ubah kata kunci atau filter yang digunakan.");
    } else {
      els.empty.innerHTML = "";
      els.grid.innerHTML = list
        .map(function (s) {
          var isSelected = state.selected.has(s.id);
          return (
            '<article class="symptom-card' + (isSelected ? " selected" : "") + '" data-id="' + UI.escapeHtml(s.id) + '" tabindex="0" role="button" aria-pressed="' + isSelected + '">' +
            '<span class="select-mark">' + UI.icon("check", 14) + "</span>" +
            '<div class="s-name">' + UI.escapeHtml(s.name_local || s.name) + "</div>" +
            '<div class="s-local">' + UI.escapeHtml(s.name) + "</div>" +
            '<div class="s-meta"><span class="s-cat">' + UI.escapeHtml(s.category || "Umum") + "</span></div>" +
            "</article>"
          );
        })
        .join("");
    }
    renderPickSummary();
  }

  function renderPickSummary() {
    updateSelectionFromPicks();
    els.runBtn.disabled = state.selected.size === 0;

    if (!state.selected.size) {
      els.summary.innerHTML =
        '<div class="alert info">' + UI.icon("info", 19) + "<div>Pilih minimal satu gejala yang Anda alami, lalu jalankan sistem pakar.</div></div>";
      return;
    }

    var pills = state.kb.symptoms
      .filter(function (s) {
        return state.selected.has(s.id);
      })
      .map(function (s) {
        return (
          '<span class="selected-pill">' + UI.escapeHtml(s.name_local || s.name) +
          '<button data-remove="' + UI.escapeHtml(s.id) + '" aria-label="Hapus">' + UI.icon("x", 13) + "</button></span>"
        );
      });

    els.summary.innerHTML =
      '<div class="card"><div class="card-body tight">' +
      '<div class="flex-between mb-1"><span class="small strong">' + state.selected.size + " gejala dipilih</span>" +
      '<button class="btn btn-ghost btn-sm" id="clear-picks" type="button">Bersihkan</button></div>' +
      '<div class="chip-row">' + pills.join("") + "</div></div></div>";

    els.summary.querySelectorAll("[data-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.selected.delete(b.getAttribute("data-remove"));
        UI.picks.set(Array.from(state.selected));
        renderPicker();
      });
    });
    var clear = document.getElementById("clear-picks");
    if (clear)
      clear.addEventListener("click", function () {
        state.selected.clear();
        UI.picks.clear();
        renderPicker();
      });
  }

  function updateSelectionFromPicks() {
    var valid = {};
    state.kb.symptoms.forEach(function (s) {
      valid[s.id] = true;
    });
    state.selected = new Set(
      UI.picks.get().filter(function (id) {
        return valid[id];
      })
    );
  }

  /* ---------------------------------------------------------------- engine */

  function runEngine() {
    readPatient();
    var result = ExpertSystem.run({
      kb: state.kb,
      patient: state.patient,
      selectedSymptomIds: Array.from(state.selected),
    });
    state.engineResult = result;

    if (!result.results.length) {
      UI.toast("Gejala yang dipilih belum cocok dengan rule mana pun.", "warning", "Tidak ada hasil");
      return;
    }
    gotoStep(3);
    renderResult();
    saveDiagnosis();
    UI.toast(
      "Kandidat teratas: " + result.results[0].disease_name + " (" + result.results[0].confidence + "%)",
      "success",
      "Sistem pakar selesai"
    );
  }

  /* ------------------------------------------------------------------ save */

  function saveDiagnosis() {
    var res = state.engineResult;
    var top = res.results[0];
    var badge = document.getElementById("save-badge");
    if (badge) badge.textContent = "Menyimpan…";

    var patientProfile = Object.assign({}, state.patient, {
      symptom_ids: res.selected_symptom_ids,
    });

    SB.saveDiagnosis({
      result: top.disease_name,
      confidence: top.confidence,
      expert_system_result: {
        engine: res.engine,
        version: res.version,
        ran_at: res.ran_at,
        red_flags: res.red_flags,
        ranked: res.ranked,
        candidates_total: res.candidates_total,
      },
      patient_profile: patientProfile,
      symptom_ids: res.selected_symptom_ids,
    })
      .then(function (saved) {
        state.savedDiagnosis = saved;
        state.saveError = null;
        if (badge) badge.className = "badge success";
        if (badge) badge.textContent = "Tersimpan";
        UI.toast("Hasil diagnosis tersimpan di riwayat.", "success");
        var chatBtn = document.getElementById("chat-about");
        if (chatBtn) chatBtn.href = "assistant.html?diagnosis=" + encodeURIComponent(saved.id);
      })
      .catch(function (err) {
        state.saveError = err;
        if (badge) badge.className = "badge danger";
        if (badge) badge.textContent = "Gagal disimpan";
        UI.toast(err.message, "error", "Riwayat tidak tersimpan");
      });
  }

  /* ------------------------------------------------------------------ hasil */

  function matchList(items, type) {
    return items
      .map(function (m) {
        return (
          '<div class="match-line ' + type + '">' +
          (type === "yes" ? UI.icon("check", 15) : '<span style="width:15px;height:15px;border:1.5px solid currentColor;border-radius:50%;display:inline-block;flex:none"></span>') +
          UI.escapeHtml(m.name_local || m.name) +
          '<span class="w">bobot ' + Number(m.weight).toFixed(2) + "</span></div>"
        );
      })
      .join("");
  }

  function renderResult() {
    var res = state.engineResult;
    var top = res.results[0];
    var others = res.results.slice(1);
    var root = els.resultRoot;

    var html = "";

    if (res.red_flags.length) {
      html +=
        '<div class="alert danger mb-3">' + UI.icon("alertTriangle", 19) +
        "<div><div class=\"alert-title\">Perhatian — gejala yang perlu diwaspadai</div>" +
        "<div>Gejala berikut dapat menandakan kondisi yang memerlukan penanganan segera: <strong>" +
        UI.escapeHtml(res.red_flags.join(", ")) + "</strong>. " + UI.escapeHtml(APP_CONFIG.EMERGENCY_MESSAGE) + "</div></div></div>";
    }

    html +=
      '<section class="card mb-3">' +
      '<div class="card-head"><h3>Hasil Sistem Pakar</h3>' +
      '<div class="card-head-actions"><span class="badge" id="save-badge">Menyimpan…</span></div></div>' +
      '<div class="card-body">' +
      '<div class="flex-between flex-wrap">' +
      '<div><div class="xsmall muted">Kandidat teratas</div>' +
      '<div style="font-family:var(--font-serif);font-size:1.65rem;font-weight:600;letter-spacing:-.02em;line-height:1.2">' + UI.escapeHtml(top.disease_name) + "</div>" +
      '<div class="mt-1">' + (top.category ? '<span class="badge primary">' + UI.escapeHtml(top.category) + "</span> " : "") +
      '<span class="badge">' + UI.escapeHtml(top.summary) + "</span></div></div>" +
      '<div style="text-align:right"><div style="font-family:var(--font-serif);font-size:2.3rem;font-weight:600;letter-spacing:-.03em;color:var(--primary);line-height:1.05">' +
      UI.percent(top.confidence) + '</div><div class="xsmall muted">confidence</div></div>' +
      "</div>" +
      '<div class="conf-bar mt-2"><span style="width:' + Math.min(100, top.relative) + '%"></span></div>' +
      '<div class="section-label">Gejala cocok</div>' +
      '<div class="match-grid">' + (top.matched.length ? matchList(top.matched.slice(0, 8), "yes") : '<span class="muted small">—</span>') + "</div>" +
      (top.missing.length
        ? '<div class="section-label">Gejala belum dipilih</div><div class="match-grid">' + matchList(top.missing.slice(0, 6), "no") + "</div>" +
          (top.missing.length > 6
            ? '<div class="xsmall muted mt-1">+' + (top.missing.length - 6) + " gejala lain pada rule ini (lihat detail rule di bawah).</div>"
            : "")
        : "") +
      '<div class="section-label">Mengapa hasil ini muncul?</div>' +
      '<div class="rule-trace">' +
      '<div class="trace-head">' + UI.icon("target", 15) + "Rule " + UI.escapeHtml(top.rule ? top.rule.name : "(tanpa rule)") + "</div>" +
      top.trace.map(function (line) { return "<div>" + UI.escapeHtml(line) + "</div>"; }).join("") +
      "</div>" +
      (top.description
        ? '<div class="section-label">Tentang ' + UI.escapeHtml(top.disease_name) + "</div><p class=\"small\" style=\"color:var(--text-soft)\">" + UI.escapeHtml(top.description) + "</p>" +
          (top.prevention ? '<p class="small muted">Pencegahan umum: ' + UI.escapeHtml(top.prevention) + "</p>" : "")
        : "") +
      "</div></section>";

    if (others.length) {
      html +=
        '<section class="card mb-3"><div class="card-head"><h3>Kandidat lain</h3>' +
        '<div class="card-head-actions"><span class="small muted">' + UI.escapeHtml(String(res.candidates_total)) + " penyakit dievaluasi</span></div></div>" +
        '<div class="card-body"><div class="rank-list">' +
        others
          .map(function (r, i) {
            return (
              '<div class="rank-item">' +
              '<div class="r-head"><span class="badge">Kemungkinan ' + (i + 2) + "</span>" +
              '<span class="r-name">' + UI.escapeHtml(r.disease_name) + "</span>" +
              '<span class="r-conf">' + UI.percent(r.confidence) + "</span></div>" +
              '<div class="conf-bar muted"><span style="width:' + Math.min(100, r.relative) + '%"></span></div>' +
              '<div class="r-reason">' + UI.escapeHtml(r.summary) + "</div>" +
              '<details class="mt-1"><summary class="xsmall muted" style="cursor:pointer">Lihat rule &amp; gejala</summary>' +
              '<div class="rule-trace mt-1"><div class="trace-head">' + UI.icon("target", 14) + "Rule " + UI.escapeHtml(r.rule ? r.rule.name : "(tanpa rule)") + "</div>" +
              r.trace.map(function (line) { return "<div>" + UI.escapeHtml(line) + "</div>"; }).join("") +
              "</div></details></div>"
            );
          })
          .join("") +
        "</div></div></section>";
    }

    html += '<div class="disclaimer-box mb-3">' + UI.escapeHtml(APP_CONFIG.DISCLAIMER) + "</div>";

    html +=
      '<div class="section-title">AI Analysis<span class="count">Gemini &amp; DeepSeek menerima konteks yang sama</span></div>' +
      '<div class="flex flex-wrap mb-2">' +
      '<button class="btn btn-secondary" type="button" data-ai="gemini">' + UI.icon("sparkles", 16) + "<span>Analisis dengan Gemini</span></button>" +
      '<button class="btn btn-secondary" type="button" data-ai="deepseek">' + UI.icon("sparkles", 16) + "<span>Analisis dengan DeepSeek</span></button>" +
      '<button class="btn btn-primary" type="button" data-ai="both">' + UI.icon("zap", 16) + "<span>Jalankan keduanya (paralel)</span></button>" +
      "</div>" +
      '<div class="ai-analysis-grid" id="ai-panels"></div>' +
      '<div id="comparison-root"></div>';

    html +=
      '<div class="flex flex-wrap mt-3">' +
      '<a class="btn btn-primary" id="chat-about" href="' +
      (state.savedDiagnosis ? "assistant.html?diagnosis=" + encodeURIComponent(state.savedDiagnosis.id) : "assistant.html") +
      '">' + UI.icon("message", 16) + "<span>Diskusikan di AI Assistant</span></a>" +
      '<button class="btn btn-secondary" type="button" id="new-diagnosis">' + UI.icon("refresh", 16) + "<span>Diagnosis baru</span></button>" +
      '<a class="btn btn-ghost" href="history.html">Lihat riwayat</a>' +
      "</div>";

    root.innerHTML = html;
    renderAIPanels();
    wireResultEvents();
  }

  function wireResultEvents() {
    document.querySelectorAll("[data-ai]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        runAnalysis(btn.getAttribute("data-ai"));
      });
    });
    var newBtn = document.getElementById("new-diagnosis");
    if (newBtn)
      newBtn.addEventListener("click", function () {
        resetWizard();
      });
  }

  function resetWizard() {
    state.engineResult = null;
    state.savedDiagnosis = null;
    state.saveError = null;
    state.ai = { gemini: emptyAIState(), deepseek: emptyAIState() };
    state.maxStep = 1;
    els.resultRoot.innerHTML = "";
    gotoStep(1);
  }

  /* --------------------------------------------------------------- AI panel */

  function panelMeta(provider) {
    return provider === "gemini"
      ? { name: "Gemini AI", letter: "G", model: "gemini-flash-latest" }
      : { name: "DeepSeek AI", letter: "D", model: "deepseek-chat" };
  }

  function renderAIPanels() {
    var root = document.getElementById("ai-panels");
    if (!root) return;
    root.innerHTML = ["gemini", "deepseek"]
      .map(function (provider) {
        var meta = panelMeta(provider);
        var st = state.ai[provider];

        var badge =
          st.status === "loading"
            ? '<span class="badge warning"><span class="spinner sm"></span> Menganalisis…</span>'
            : st.status === "success"
            ? '<span class="badge success">Selesai</span>'
            : st.status === "error"
            ? '<span class="badge danger">Gagal</span>'
            : '<span class="badge">Menunggu</span>';

        var body;
        if (st.status === "loading") {
          body =
            '<div class="ai-placeholder"><div class="spinner lg"></div>' +
            "<div><strong>" + meta.name + "</strong> sedang menganalisis konteks gejala dan hasil sistem pakar…</div>" +
            '<div class="typing-dots"><span></span><span></span><span></span></div></div>';
        } else if (st.status === "success") {
          body =
            '<div class="md">' + UI.renderMarkdown(st.text) + "</div>" +
            '<div class="xsmall muted mt-2">Model: ' + UI.escapeHtml(st.model || meta.model) + (st.at ? " · " + UI.formatDate(st.at, { withTime: true }) : "") + "</div>";
        } else if (st.status === "error") {
          body =
            '<div class="alert danger">' + UI.icon("alertTriangle", 19) +
            "<div><div class=\"alert-title\">" + meta.name + " tidak dapat memberikan analisis saat ini</div>" +
            "<div>" + UI.escapeHtml(st.error || "Silakan coba lagi.") + "</div></div></div>" +
            '<div class="mt-2"><button class="btn btn-secondary btn-sm" type="button" data-retry="' + provider + '">' + UI.icon("refresh", 15) + "<span>Coba lagi</span></button></div>";
        } else {
          body =
            '<div class="ai-placeholder"><span class="big">' + meta.letter + "</span>" +
            "<div>Belum dijalankan. Tekan tombol di atas atau " +
            '<button class="btn btn-ghost btn-sm" type="button" data-retry="' + provider + '">jalankan ' + meta.name + "</button>.</div></div>";
        }

        return (
          '<section class="card ai-panel" id="ai-panel-' + provider + '">' +
          '<div class="ai-panel-head"><span class="ai-logo ' + provider + '">' + meta.letter + "</span>" +
          "<div><div class=\"ai-name\">" + meta.name + '</div><div class="xsmall muted">' + meta.model + "</div></div>" +
          '<span class="ai-status">' + badge + "</span></div>" +
          '<div class="ai-panel-body">' + body + "</div>" +
          "</section>"
        );
      })
      .join("");

    root.querySelectorAll("[data-retry]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        runAnalysis(btn.getAttribute("data-retry"));
      });
    });

    renderComparison();
  }

  /* ---------------------------------------------------------------- context */

  function buildAIContext() {
    var res = state.engineResult;
    var ranked = res.ranked.map(function (r) {
      return {
        name: r.disease_name,
        confidence: r.confidence,
        category: r.category || null,
        matched: r.matched.map(function (m) { return m.name_local || m.name; }),
        missing: r.missing.map(function (m) { return m.name_local || m.name; }),
      };
    });
    var symptoms = res.selected_symptoms.map(function (s) {
      return { name: s.name, label: s.name_local };
    });
    return {
      app: APP_CONFIG.APP_NAME,
      language: "id",
      patient: state.patient,
      symptoms: symptoms,
      expert_system: {
        engine: res.engine,
        version: res.version,
        top_result: ranked[0] || null,
        ranked: ranked,
        candidates_total: res.candidates_total,
        red_flags: res.red_flags || [],
      },
      red_flags: res.red_flags || [],
    };
  }

  /* --------------------------------------------------------------- run AI */

  function runAnalysis(which) {
    var providers = which === "both" ? ["gemini", "deepseek"] : [which];
    providers.forEach(function (provider) {
      if (state.ai[provider].status === "loading") return;
      state.ai[provider] = { status: "loading", text: "", error: null, model: null, at: null };
    });
    renderAIPanels();

    providers.forEach(function (provider) {
      SB.aiAnalyze(provider, { context: buildAIContext() })
        .then(function (data) {
          state.ai[provider] = {
            status: "success",
            text: (data && (data.content || data.text)) || "",
            error: null,
            model: (data && data.model) || panelMeta(provider).model,
            at: new Date().toISOString(),
          };
          UI.toast(panelMeta(provider).name + " selesai menganalisis.", "success");
          renderAIPanels();
          persistAnalyses();
        })
        .catch(function (err) {
          state.ai[provider] = { status: "error", text: "", error: err.message, model: null };
          UI.toast(panelMeta(provider).name + " sedang mengalami gangguan.", "warning", "Analisis gagal");
          renderAIPanels();
        });
    });
  }

  function persistAnalyses() {
    if (!state.savedDiagnosis) return;
    var gemini = state.ai.gemini.status === "success" ? state.ai.gemini.text : null;
    var deepseek = state.ai.deepseek.status === "success" ? state.ai.deepseek.text : null;
    if (!gemini && !deepseek) return;
    SB.updateDiagnosisAI(state.savedDiagnosis.id, {
      gemini_analysis: gemini,
      deepseek_analysis: deepseek,
    }).catch(function (err) {
      console.warn("[Aplikasi Kesehatan] gagal menyimpan analisis AI:", err.message);
    });
  }

  /* ------------------------------------------------------------ perbandingan */

  var STOPWORDS = {};

  function normalizeStatement(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[*_`>#\[\]()]/g, " ")
      .replace(/[^a-z0-9\u00c0-\u024f\s-]/gi, " ")
      .split(/\s+/)
      .filter(function (w) {
        return w.length > 2 && !STOPWORDS[w];
      });
  }

  function statementsOf(text) {
    var out = [];
    String(text || "")
      .split(/\n+/)
      .forEach(function (raw) {
        var line = raw.trim();
        if (!line || /^#{1,6}\s/.test(line) || /^\|/.test(line)) return;
        var isBullet = /^[-*+•]\s+/.test(line) || /^\d+[.)]\s+/.test(line);
        var content = line.replace(/^[-*+•]\s+/, "").replace(/^\d+[.)]\s+/, "");
        if (isBullet) {
          if (content.length >= 24) out.push(content);
          return;
        }
        content
          .replace(/([.!?])\s+/g, "$1\u0000")
          .split("\u0000")
          .map(function (s) { return s.trim(); })
          .forEach(function (sentence) {
            if (sentence.length >= 40) out.push(sentence);
          });
      });
    return out;
  }

  function jaccard(aTokens, bTokens) {
    var a = new Set(aTokens);
    var b = new Set(bTokens);
    if (!a.size || !b.size) return 0;
    var inter = 0;
    a.forEach(function (t) {
      if (b.has(t)) inter++;
    });
    return inter / (a.size + b.size - inter);
  }

  function extractConclusion(text) {
    var m = String(text || "").match(/#{1,4}\s*Ringkasan[^\n]*\n+([\s\S]{0,700}?)(?=\n#{1,4}\s|\n\n\n|$)/i);
    var snippet = m ? m[1] : String(text || "").slice(0, 420);
    snippet = snippet.replace(/[*_`>#]/g, "").trim();
    return snippet.slice(0, 420);
  }

  function compareAnalyses(geminiText, deepseekText) {
    var gStatements = statementsOf(geminiText);
    var dStatements = statementsOf(deepseekText);
    var gTokens = gStatements.map(normalizeStatement);
    var dTokens = dStatements.map(normalizeStatement);
    var usedD = {};
    var similarities = [];
    var differencesG = [];
    var differencesD = [];

    gStatements.forEach(function (statement, i) {
      var best = { score: 0, index: -1 };
      dStatements.forEach(function (_, j) {
        if (usedD[j]) return;
        var score = jaccard(gTokens[i], dTokens[j]);
        if (score > best.score) best = { score: score, index: j };
      });
      if (best.index >= 0 && best.score >= 0.42) {
        usedD[best.index] = true;
        similarities.push({ a: statement, b: dStatements[best.index], score: best.score });
      } else {
        differencesG.push(statement);
      }
    });
    dStatements.forEach(function (statement, j) {
      if (!usedD[j]) differencesD.push(statement);
    });

    return {
      gemini_conclusion: extractConclusion(geminiText),
      deepseek_conclusion: extractConclusion(deepseekText),
      similarities: similarities.sort(function (a, b) { return b.score - a.score; }).slice(0, 3),
      differences_gemini: differencesG.slice(0, 3),
      differences_deepseek: differencesD.slice(0, 3),
    };
  }

  function renderComparison() {
    var root = document.getElementById("comparison-root");
    if (!root) return;
    var g = state.ai.gemini;
    var d = state.ai.deepseek;
    if (g.status !== "success" || d.status !== "success") {
      if (g.status === "loading" || d.status === "loading" || g.status === "success" || d.status === "success") {
        root.innerHTML =
          '<div class="section-label">Perbandingan AI</div>' +
          '<div class="ai-placeholder card"><div class="spinner"></div><div>Perbandingan ditampilkan setelah kedua AI selesai menganalisis.</div></div>';
      } else {
        root.innerHTML = "";
      }
      return;
    }

    var cmp = compareAnalyses(g.text, d.text);
    var simHtml = cmp.similarities.length
      ? cmp.similarities
          .map(function (s) {
            return (
              '<div class="sim-item"><span class="sim-tag">Kemiripan ' + Math.round(s.score * 100) + "%</span>" +
              "<div>Gemini: " + UI.escapeHtml(s.a.slice(0, 220)) + "</div>" +
              "<div class=\"mt-1\">DeepSeek: " + UI.escapeHtml(s.b.slice(0, 220)) + "</div></div>"
            );
          })
          .join("")
      : '<div class="sim-item diff">Tidak ditemukan pernyataan yang sangat mirip secara otomatis — kedua analisis menggunakan sudut pandang yang berbeda.</div>';

    function diffHtml(items) {
      if (!items.length) return '<div class="sim-item">Tidak ada poin berbeda yang menonjol.</div>';
      return items
        .map(function (s) {
          return '<div class="sim-item diff">' + UI.escapeHtml(s.slice(0, 260)) + "</div>";
        })
        .join("");
    }

    root.innerHTML =
      '<div class="section-title">Perbandingan AI<span class="count">otomatis dari kemiripan kalimat kedua analisis</span></div>' +
      '<div class="compare-grid mb-2">' +
      '<div class="compare-col gemini"><h4>' + UI.icon("sparkles", 15) + "Kesimpulan Gemini</h4>" +
      '<div class="compare-summary gemini">' + UI.escapeHtml(cmp.gemini_conclusion || "–") + "</div></div>" +
      '<div class="compare-col deepseek"><h4>' + UI.icon("sparkles", 15) + "Kesimpulan DeepSeek</h4>" +
      '<div class="compare-summary deepseek">' + UI.escapeHtml(cmp.deepseek_conclusion || "–") + "</div></div>" +
      "</div>" +
      '<div class="grid grid-2">' +
      '<div><div class="card-title-sm">Similarities — hal yang sama-sama disebutkan</div><div class="sim-list">' + simHtml + "</div></div>" +
      "<div><div class=\"card-title-sm\">Differences — hal yang berbeda</div>" +
      '<div class="stack-sm"><div><div class="xsmall strong mb-1">Hanya pada Gemini</div>' + diffHtml(cmp.differences_gemini) + "</div>" +
      '<div><div class="xsmall strong mb-1">Hanya pada DeepSeek</div>' + diffHtml(cmp.differences_deepseek) + "</div></div></div>" +
      "</div>" +
      '<div class="disclaimer-box mt-2">Perbandingan ini dihitung otomatis dari teks kedua AI dan hanya bersifat informasi tambahan. Aplikasi tidak menilai mana AI yang lebih benar — hasil utama tetap berasal dari sistem pakar.</div>';
  }

  /* ------------------------------------------------------------------ init */

  async function init() {
    STOPWORDS = {};
    ["dan","atau","yang","untuk","dengan","pada","ini","itu","adalah","akan","tidak","bisa","dapat","dari","ke","di","se","oleh","karena","juga","lebih","anda","saya","nya","para","jika","agar","serta","namun","tetapi","the","and","for","with","that","this","are","was","were","has","have","not","you","your"].forEach(function (w) {
      STOPWORDS[w] = true;
    });

    var session = await Auth.requireSession();
    if (!session) return;
    UI.mountShell({ page: "diagnosis", title: "Diagnosis", subtitle: "Wizard sistem pakar + analisis AI" });
    UI.hydrateIcons(document);

    els.resultRoot = document.getElementById("result-root");
    els.resultRoot.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Memuat basis pengetahuan…</span></div>';

    try {
      state.kb = await SB.loadKnowledgeBase();
    } catch (err) {
      document.getElementById("page-alert").innerHTML = UI.alert("danger", "Gagal memuat basis pengetahuan", UI.escapeHtml(err.message));
      els.resultRoot.innerHTML = "";
      return;
    }
    els.resultRoot.innerHTML = "";

    els.search = document.getElementById("symptom-search");
    els.grid = document.getElementById("symptom-grid");
    els.empty = document.getElementById("symptom-empty");
    els.summary = document.getElementById("pick-summary");
    els.runBtn = document.getElementById("run-engine");
    els.categoryChips = document.getElementById("symptom-category-chips");
    els.statusChips = document.getElementById("symptom-status-chips");

    loadPatient();
    updateSelectionFromPicks();
    renderCategoryChips();
    renderPicker();

    document.querySelectorAll(".wizard-step").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = Number(btn.getAttribute("data-step"));
        if (target <= state.maxStep) {
          readPatient();
          gotoStep(target);
        }
      });
    });

    document.getElementById("to-step-2").addEventListener("click", function () {
      readPatient();
      gotoStep(2);
    });
    document.getElementById("to-step-1").addEventListener("click", function () {
      gotoStep(1);
    });
    document.getElementById("run-engine").addEventListener("click", function () {
      runEngine();
    });
    document.getElementById("reset-wizard").addEventListener("click", function () {
      UI.confirm({
        title: "Mulai ulang wizard?",
        message: "Profil, pilihan gejala, dan hasil saat ini akan dikosongkan. Riwayat yang sudah tersimpan tetap aman.",
        confirmText: "Ya, mulai ulang",
        danger: true,
      }).then(function (ok) {
        if (ok) resetWizard();
      });
    });

    els.search.addEventListener(
      "input",
      UI.debounce(function () {
        renderPicker();
      }, 180)
    );

    els.categoryChips.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-category]");
      if (!chip) return;
      els.categoryChips.querySelectorAll("[data-category]").forEach(function (c) {
        c.classList.remove("active");
      });
      chip.classList.add("active");
      renderPicker();
    });

    els.statusChips.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-status]");
      if (!chip) return;
      els.statusChips.querySelectorAll("[data-status]").forEach(function (c) {
        c.classList.remove("active");
      });
      chip.classList.add("active");
      renderPicker();
    });

    els.grid.addEventListener("click", function (e) {
      var card = e.target.closest(".symptom-card");
      if (!card) return;
      var id = card.getAttribute("data-id");
      var symptom = state.kb.symptoms.find(function (s) {
        return s.id === id;
      });
      var list = UI.picks.toggle(id);
      var isSelected = list.indexOf(id) !== -1;
      if (isSelected) state.selected.add(id);
      else state.selected.delete(id);
      card.classList.toggle("selected", isSelected);
      card.setAttribute("aria-pressed", String(isSelected));
      if (symptom) {
        UI.toast((symptom.name_local || symptom.name) + (isSelected ? " dipilih" : " dihapus"), isSelected ? "success" : "info");
      }
      renderPickSummary();
    });

    els.grid.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var card = e.target.closest(".symptom-card");
      if (!card) return;
      e.preventDefault();
      card.click();
    });
  }

  init();
})();
