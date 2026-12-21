/* ============================================================================
   Aplikasi Kesehatan — admin.js
   Admin panel: statistik, CRUD penyakit & gejala, editor relasi/bobot/rule,
   log penggunaan AI, dan workflow import dataset CSV di browser.
   ============================================================================ */

(function () {
  "use strict";

  var SYMPTOM_META = [
    { name: "Fever", name_local: "Demam", category: "Umum", icon: "🤒" },
    { name: "Cough", name_local: "Batuk", category: "Pernapasan", icon: "😷" },
    { name: "Fatigue", name_local: "Kelelahan", category: "Umum", icon: "😴" },
    { name: "Difficulty Breathing", name_local: "Sesak Napas", category: "Pernapasan", icon: "😮‍💨" },
  ];

  var CATEGORIES = [
    "Infeksi & Penyakit Menular", "Saluran Pernapasan", "Kardiovaskular", "Pencernaan & Hati",
    "Ginjal & Saluran Kemih", "Endokrin & Metabolik", "Neurologis", "Kesehatan Mental",
    "Muskuloskeletal", "Kulit", "Mata & THT", "Kanker & Onkologi", "Autoimun",
    "Genetik & Kelainan Bawaan", "Darah", "Lainnya",
  ];

  var state = {
    active: "stats",
    loaded: {},
    diseases: [],
    symptoms: [],
    importReport: null,
  };

  function refreshKnowledgeCache() {
    SB.clearKnowledgeCache();
  }

  function notifyChanged() {
    refreshKnowledgeCache();
  }

  /* ------------------------------------------------------------------- tabs */

  function switchTab(name) {
    state.active = name;
    document.querySelectorAll("#admin-tabs .tab").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-tab") === name);
    });
    document.querySelectorAll(".tab-panel").forEach(function (p) {
      p.classList.toggle("active", p.id === "tab-" + name);
    });
    var loaders = {
      stats: renderStats,
      diseases: renderDiseases,
      symptoms: renderSymptoms,
      relations: renderRelationsTab,
      usage: renderUsage,
      import: renderImport,
    };
    if (loaders[name] && (!state.loaded[name] || name === "stats")) {
      state.loaded[name] = true;
      loaders[name]();
    }
  }

  function panel(name) {
    return document.getElementById("tab-" + name);
  }

  function loadingPanels(name, text) {
    panel(name).innerHTML = '<div class="loading-block"><div class="spinner"></div><span>' + UI.escapeHtml(text) + "</span></div>";
  }

  function alertIn(name, type, title, message) {
    panel(name).insertAdjacentHTML("afterbegin", UI.alert(type, title, message));
  }

  /* ------------------------------------------------------------------ stats */

  async function renderStats() {
    loadingPanels("stats", "Menghitung statistik…");
    try {
      var stats = await SB.adminStats();
      var imports = await SB.listDatasetImports().catch(function () { return []; });
      var usage = await SB.listUsageLogs({ limit: 10 }).catch(function () { return { data: [], count: 0 }; });

      var cards = [
        ["diseases", "Penyakit", "book", ""],
        ["symptoms", "Gejala", "thermometer", "amber"],
        ["disease_symptoms", "Relasi penyakit-gejala", "target", "green"],
        ["rules", "Rule sistem pakar", "zap", "blue"],
        ["profiles", "Pengguna", "users", ""],
        ["diagnosis_history", "Total diagnosis", "activity", "green"],
        ["ai_conversations", "Percakapan AI", "message", "blue"],
        ["ai_usage_logs", "Log panggilan AI", "chart", "amber"],
      ];

      panel("stats").innerHTML =
        '<div class="stat-grid mb-3">' +
        cards
          .map(function (c) {
            return (
              '<div class="stat-card"><span class="stat-ico ' + c[3] + '" data-icon="' + c[2] + '"></span>' +
              "<div><div class=\"stat-value\">" + (stats[c[0]] === undefined ? "–" : stats[c[0]]) + "</div>" +
              '<div class="stat-label">' + c[1] + "</div></div></div>"
            );
          })
          .join("") +
        "</div>" +
        '<div class="grid grid-2">' +
        '<section class="card"><div class="card-head"><h3>Panggilan AI terakhir</h3>' +
        '<div class="card-head-actions"><button class="btn btn-ghost btn-sm" id="goto-usage" type="button">Lihat semua</button></div></div>' +
        '<div class="card-body tight">' +
        (usage.data && usage.data.length
          ? usage.data
              .map(function (log) {
                return (
                  '<div class="list-row"><span class="stat-ico ' + (log.success ? "green" : "red") + '" data-icon="' + (log.success ? "checkCircle" : "xCircle") + '"></span>' +
                  '<div class="grow"><div class="row-title">' + UI.escapeHtml(log.provider) + " · " + UI.escapeHtml(log.mode || "–") + "</div>" +
                  '<div class="row-sub">' + UI.timeAgo(log.created_at) + (log.error ? " · " + UI.escapeHtml(String(log.error).slice(0, 60)) : "") + "</div></div>" +
                  '<span class="badge ' + (log.success ? "success" : "danger") + '">' + (log.latency_ms ? log.latency_ms + " ms" : "–") + "</span></div>"
                );
              })
              .join("")
          : UI.emptyState("zap", "Belum ada log", "Log muncul setelah Edge Functions AI dijalankan.")) +
        "</div></section>" +
        '<section class="card"><div class="card-head"><h3>Import dataset terakhir</h3></div><div class="card-body tight">' +
        (imports.length
          ? imports
              .map(function (im) {
                return (
                  '<div class="list-row"><span class="stat-ico blue" data-icon="upload"></span>' +
                  '<div class="grow"><div class="row-title">' + UI.escapeHtml(im.filename || "dataset.csv") + "</div>" +
                  '<div class="row-sub">' + UI.formatDate(im.created_at, { withTime: true }) + " · " + im.rows_valid + "/" + im.rows_total + " baris valid</div></div>" +
                  '<span class="badge primary">' + im.relationships_upserted + " relasi</span></div>"
                );
              })
              .join("")
          : UI.emptyState("upload", "Belum pernah import", "Gunakan tab Import Dataset untuk mengunggah CSV Kaggle.")) +
        "</div></section></div>";

      UI.hydrateIcons(panel("stats"));
      var goto = document.getElementById("goto-usage");
      if (goto) goto.addEventListener("click", function () { switchTab("usage"); });
    } catch (err) {
      panel("stats").innerHTML = UI.alert("danger", "Gagal memuat statistik", UI.escapeHtml(err.message));
    }
  }

  /* --------------------------------------------------------------- diseases */

  async function loadDiseases(force) {
    if (!state.diseases.length || force) {
      state.diseases = await SB.selectTable("diseases", "*", { order: "name" });
    }
    return state.diseases;
  }

  function categoryOptions(selected) {
    return (
      '<option value="">— Tanpa kategori —</option>' +
      CATEGORIES.map(function (c) {
        return '<option value="' + UI.escapeHtml(c) + '"' + (c === selected ? " selected" : "") + ">" + UI.escapeHtml(c) + "</option>";
      }).join("")
    );
  }

  function diseaseFormModal(disease) {
    var isEdit = !!disease;
    var d = disease || {};
    var handle = UI.modal({
      title: isEdit ? "Ubah penyakit" : "Tambah penyakit",
      size: "wide",
      body:
        '<div class="field"><label for="f-name">Nama penyakit</label><input class="input" id="f-name" value="' + UI.escapeHtml(d.name || "") + '" placeholder="cth. Pneumonia"></div>' +
        '<div class="field"><label for="f-category">Kategori</label><select class="select" id="f-category">' + categoryOptions(d.category) + "</select></div>" +
        '<div class="field"><label for="f-description">Deskripsi edukatif</label><textarea class="textarea" id="f-description" placeholder="2–3 kalimat, edukatif, tanpa klaim diagnosis pasti">' + UI.escapeHtml(d.description || "") + "</textarea></div>" +
        '<div class="field"><label for="f-prevention">Pencegahan</label><textarea class="textarea" id="f-prevention" placeholder="1–2 kalimat saran pencegahan umum">' + UI.escapeHtml(d.prevention || "") + "</textarea></div>",
      actions: [
        { label: "Batal", class: "btn-secondary", onClick: function (h) { h.close(); } },
        {
          label: isEdit ? "Simpan perubahan" : "Tambah penyakit",
          class: "btn-primary",
          onClick: async function (h, btn) {
            var name = handle.body.querySelector("#f-name").value.trim();
            if (name.length < 2) {
              UI.toast("Nama penyakit minimal 2 karakter.", "warning");
              return;
            }
            var patch = {
              name: name,
              category: handle.body.querySelector("#f-category").value || null,
              description: handle.body.querySelector("#f-description").value.trim() || null,
              prevention: handle.body.querySelector("#f-prevention").value.trim() || null,
            };
            UI.buttonLoading(btn, true);
            try {
              if (isEdit) await SB.updateTable("diseases", d.id, patch);
              else await SB.insertTable("diseases", patch);
              notifyChanged();
              h.close();
              UI.toast(isEdit ? "Penyakit diperbarui." : "Penyakit ditambahkan.", "success");
              await loadDiseases(true);
              renderDiseases(true);
            } catch (err) {
              UI.buttonLoading(btn, false);
              UI.toast(err.message, "error", "Gagal menyimpan");
            }
          },
        },
      ],
    });
  }

  async function renderDiseases(skipLoad) {
    if (!skipLoad) loadingPanels("diseases", "Memuat penyakit…");
    try {
      var list = await loadDiseases(skipLoad);
      panel("diseases").innerHTML =
        '<div class="flex-between mb-2"><span class="small muted">' + list.length + " penyakit pada basis pengetahuan</span>" +
        '<button class="btn btn-primary" id="add-disease" type="button">' + UI.icon("plus", 16) + "<span>Tambah penyakit</span></button></div>" +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Nama</th><th>Kategori</th><th>Gejala</th><th></th></tr></thead><tbody>' +
        list
          .map(function (d) {
            return (
              "<tr><td><div class=\"strong\">" + UI.escapeHtml(d.name) + "</div>" +
              '<div class="xsmall muted">' + UI.escapeHtml((d.description || "").slice(0, 90)) + (d.description && d.description.length > 90 ? "…" : "") + "</div></td>" +
              "<td>" + (d.category ? '<span class="badge">' + UI.escapeHtml(d.category) + "</span>" : "–") + "</td>" +
              '<td class="num">' + (d.profile_stats && d.profile_stats.n ? d.profile_stats.n + " pasien" : "–") + "</td>" +
              '<td><div class="td-actions">' +
              '<button class="btn btn-secondary btn-sm" data-edit="' + UI.escapeHtml(d.id) + '">Ubah</button>' +
              '<button class="btn btn-ghost btn-sm" data-del="' + UI.escapeHtml(d.id) + '" aria-label="Hapus">' + UI.icon("trash", 15) + "</button>" +
              "</div></td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div>";

      document.getElementById("add-disease").addEventListener("click", function () {
        diseaseFormModal(null);
      });
      panel("diseases").querySelectorAll("[data-edit]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var d = list.find(function (x) { return x.id === btn.getAttribute("data-edit"); });
          if (d) diseaseFormModal(d);
        });
      });
      panel("diseases").querySelectorAll("[data-del]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var d = list.find(function (x) { return x.id === btn.getAttribute("data-del"); });
          if (!d) return;
          var ok = await UI.confirm({
            title: "Hapus " + d.name + "?",
            message: "Relasi gejala dan rule yang bergantung padanya akan ikut terhapus (cascade).",
            confirmText: "Ya, hapus",
            danger: true,
          });
          if (!ok) return;
          try {
            await SB.deleteTable("diseases", d.id);
            notifyChanged();
            UI.toast("Penyakit dihapus.", "success");
            await loadDiseases(true);
            renderDiseases(true);
          } catch (err) {
            UI.toast(err.message, "error", "Gagal menghapus");
          }
        });
      });
    } catch (err) {
      panel("diseases").innerHTML = UI.alert("danger", "Gagal memuat penyakit", UI.escapeHtml(err.message));
    }
  }

  /* --------------------------------------------------------------- symptoms */

  async function loadSymptoms(force) {
    if (!state.symptoms.length || force) {
      state.symptoms = await SB.selectTable("symptoms", "*", { order: "name_local" });
    }
    return state.symptoms;
  }

  function symptomFormModal(symptom) {
    var isEdit = !!symptom;
    var s = symptom || {};
    var handle = UI.modal({
      title: isEdit ? "Ubah gejala" : "Tambah gejala",
      size: "wide",
      body:
        '<div class="form-grid">' +
        '<div class="field"><label for="f-name">Nama (dataset)</label><input class="input" id="f-name" value="' + UI.escapeHtml(s.name || "") + '" placeholder="cth. Fever"></div>' +
        '<div class="field"><label for="f-local">Nama tampilan (Indonesia)</label><input class="input" id="f-local" value="' + UI.escapeHtml(s.name_local || "") + '" placeholder="cth. Demam"></div>' +
        '<div class="field"><label for="f-icon">Ikon (opsional)</label><input class="input" id="f-icon" value="' + UI.escapeHtml(s.icon || "") + '" placeholder="Nilai ikon"></div>' +
        '<div class="field"><label for="f-category">Kategori</label><input class="input" id="f-category" value="' + UI.escapeHtml(s.category || "") + '" placeholder="cth. Umum"></div>' +
        "</div>" +
        '<div class="field"><label for="f-description">Deskripsi</label><textarea class="textarea" id="f-description" placeholder="Penjelasan edukatif gejala">' + UI.escapeHtml(s.description || "") + "</textarea></div>",
      actions: [
        { label: "Batal", class: "btn-secondary", onClick: function (h) { h.close(); } },
        {
          label: isEdit ? "Simpan perubahan" : "Tambah gejala",
          class: "btn-primary",
          onClick: async function (h, btn) {
            var name = handle.body.querySelector("#f-name").value.trim();
            if (name.length < 2) {
              UI.toast("Nama gejala minimal 2 karakter.", "warning");
              return;
            }
            var patch = {
              name: name,
              name_local: handle.body.querySelector("#f-local").value.trim() || null,
              icon: handle.body.querySelector("#f-icon").value.trim() || null,
              category: handle.body.querySelector("#f-category").value.trim() || null,
              description: handle.body.querySelector("#f-description").value.trim() || null,
            };
            UI.buttonLoading(btn, true);
            try {
              if (isEdit) await SB.updateTable("symptoms", s.id, patch);
              else await SB.insertTable("symptoms", patch);
              notifyChanged();
              h.close();
              UI.toast(isEdit ? "Gejala diperbarui." : "Gejala ditambahkan.", "success");
              await loadSymptoms(true);
              renderSymptoms(true);
            } catch (err) {
              UI.buttonLoading(btn, false);
              UI.toast(err.message, "error", "Gagal menyimpan");
            }
          },
        },
      ],
    });
  }

  async function renderSymptoms(skipLoad) {
    if (!skipLoad) loadingPanels("symptoms", "Memuat gejala…");
    try {
      var list = await loadSymptoms(skipLoad);
      panel("symptoms").innerHTML =
        '<div class="flex-between mb-2"><span class="small muted">' + list.length + " gejala pada basis pengetahuan</span>" +
        '<button class="btn btn-primary" id="add-symptom" type="button">' + UI.icon("plus", 16) + "<span>Tambah gejala</span></button></div>" +
        '<div class="table-wrap"><table class="table"><thead><tr><th>Gejala</th><th>Kategori</th><th>Deskripsi</th><th></th></tr></thead><tbody>' +
        list
          .map(function (s) {
            return (
              "<tr><td><div class=\"strong\">" + UI.escapeHtml(s.name_local || s.name) + "</div>" +
              '<div class="xsmall muted mono">' + UI.escapeHtml(s.name) + "</div></td>" +
              "<td>" + (s.category ? '<span class="badge">' + UI.escapeHtml(s.category) + "</span>" : "–") + "</td>" +
              '<td class="small muted">' + UI.escapeHtml((s.description || "").slice(0, 110)) + ((s.description || "").length > 110 ? "…" : "") + "</td>" +
              '<td><div class="td-actions">' +
              '<button class="btn btn-secondary btn-sm" data-edit="' + UI.escapeHtml(s.id) + '">Ubah</button>' +
              '<button class="btn btn-ghost btn-sm" data-del="' + UI.escapeHtml(s.id) + '" aria-label="Hapus">' + UI.icon("trash", 15) + "</button>" +
              "</div></td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div>";

      document.getElementById("add-symptom").addEventListener("click", function () {
        symptomFormModal(null);
      });
      panel("symptoms").querySelectorAll("[data-edit]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var s = list.find(function (x) { return x.id === btn.getAttribute("data-edit"); });
          if (s) symptomFormModal(s);
        });
      });
      panel("symptoms").querySelectorAll("[data-del]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var s = list.find(function (x) { return x.id === btn.getAttribute("data-del"); });
          if (!s) return;
          var ok = await UI.confirm({
            title: "Hapus gejala " + (s.name_local || s.name) + "?",
            message: "Relasi penyakit dan kondisi rule yang memakai gejala ini akan ikut terhapus (cascade).",
            confirmText: "Ya, hapus",
            danger: true,
          });
          if (!ok) return;
          try {
            await SB.deleteTable("symptoms", s.id);
            notifyChanged();
            UI.toast("Gejala dihapus.", "success");
            await loadSymptoms(true);
            renderSymptoms(true);
          } catch (err) {
            UI.toast(err.message, "error", "Gagal menghapus");
          }
        });
      });
    } catch (err) {
      panel("symptoms").innerHTML = UI.alert("danger", "Gagal memuat gejala", UI.escapeHtml(err.message));
    }
  }

  /* --------------------------------------------------- relations & weights */

  async function renderRelationsTab() {
    loadingPanels("relations", "Memuat relasi…");
    try {
      var diseases = await loadDiseases();
      await loadSymptoms();
      panel("relations").innerHTML =
        '<section class="card mb-3"><div class="card-body tight">' +
        '<div class="flex flex-wrap" style="gap:12px">' +
        '<div class="field grow" style="margin:0;min-width:240px"><label for="rel-disease">Pilih penyakit</label>' +
        '<select class="select" id="rel-disease"><option value="">— Pilih penyakit —</option>' +
        diseases.map(function (d) { return '<option value="' + UI.escapeHtml(d.id) + '">' + UI.escapeHtml(d.name) + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field" style="margin:0"><label>&nbsp;</label><button class="btn btn-primary" id="rel-load" type="button">Tampilkan relasi</button></div>' +
        "</div></div></section>" +
        '<div id="rel-area">' + UI.emptyState("target", "Belum ada penyakit dipilih", "Pilih penyakit untuk mengatur gejala, bobot, dan prioritas rule-nya.") + "</div>";

      document.getElementById("rel-load").addEventListener("click", function () {
        var id = document.getElementById("rel-disease").value;
        if (id) renderRelationsFor(id);
      });
    } catch (err) {
      panel("relations").innerHTML = UI.alert("danger", "Gagal memuat data", UI.escapeHtml(err.message));
    }
  }

  async function renderRelationsFor(diseaseId) {
    var area = document.getElementById("rel-area");
    area.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Memuat relasi…</span></div>';
    try {
      var disease = state.diseases.find(function (d) { return d.id === diseaseId; });
      var rels = await SB.selectTable(
        "disease_symptoms",
        "id,symptom_id,weight,symptoms(name,name_local,icon)",
        { eq: { disease_id: diseaseId } }
      );
      var rules = await SB.selectTable("rules", "id,rule_name,priority", { eq: { disease_id: diseaseId } });
      var rule = rules[0] || null;

      var rows = rels
        .map(function (r) {
          var s = r.symptoms || {};
          return (
            '<tr><td><div class="strong">' + UI.escapeHtml(s.name_local || s.name || "Gejala") + "</div>" +
            '<div class="xsmall muted mono">' + UI.escapeHtml(s.name || "") + "</div></td>" +
            '<td style="max-width:160px"><input class="input" type="number" min="0" max="1" step="0.01" value="' + Number(r.weight).toFixed(2) + '" data-weight="' + UI.escapeHtml(r.id) + '"></td>' +
            '<td><div class="td-actions">' +
            '<button class="btn btn-secondary btn-sm" data-save="' + UI.escapeHtml(r.id) + '" data-symptom="' + UI.escapeHtml(r.symptom_id) + '">Simpan</button>' +
            '<button class="btn btn-ghost btn-sm" data-del="' + UI.escapeHtml(r.id) + '" aria-label="Hapus">' + UI.icon("trash", 15) + "</button>" +
            "</div></td></tr>"
          );
        })
        .join("");

      var usedSymptoms = {};
      rels.forEach(function (r) { usedSymptoms[r.symptom_id] = true; });
      var availableSymptoms = state.symptoms.filter(function (s) { return !usedSymptoms[s.id]; });

      area.innerHTML =
        '<div class="card mb-3"><div class="card-head"><h3>' + UI.escapeHtml(disease ? disease.name : "Penyakit") + '</h3>' +
        '<div class="card-head-actions"><span class="badge">' + rels.length + " relasi</span></div></div>" +
        '<div class="card-body">' +
        (rels.length
          ? '<div class="table-wrap"><table class="table"><thead><tr><th>Gejala</th><th>Bobot (0–1)</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>"
          : UI.emptyState("target", "Belum ada relasi", "Tambahkan gejala di bawah untuk penyakit ini.")) +
        '<div class="section-label">Tambah relasi</div>' +
        '<div class="flex flex-wrap" style="gap:12px">' +
        '<select class="select grow" id="add-rel-symptom" style="min-width:220px"><option value="">— Pilih gejala —</option>' +
        availableSymptoms.map(function (s) { return '<option value="' + UI.escapeHtml(s.id) + '">' + UI.escapeHtml(s.name_local || s.name) + " (" + UI.escapeHtml(s.name) + ")</option>"; }).join("") +
        "</select>" +
        '<input class="input" type="number" id="add-rel-weight" min="0" max="1" step="0.01" value="0.70" style="max-width:130px">' +
        '<button class="btn btn-primary" id="add-rel-btn" type="button">Tambah</button>' +
        "</div></div></div>" +
        '<section class="card"><div class="card-head"><h3>Rule sistem pakar</h3></div><div class="card-body">' +
        (rule
          ? '<div class="flex flex-wrap" style="gap:12px;align-items:flex-end">' +
            '<div class="field" style="margin:0"><label>Nama rule</label><input class="input" value="' + UI.escapeHtml(rule.rule_name) + '" disabled></div>' +
            '<div class="field" style="margin:0"><label>Prioritas</label><input class="input" type="number" id="rule-priority" value="' + Number(rule.priority) + '" style="max-width:140px"></div>' +
            '<button class="btn btn-secondary" id="save-rule" type="button">Simpan prioritas</button></div>'
          : '<p class="muted small">Belum ada rule untuk penyakit ini.</p>') +
        "</div></section>";

      area.querySelectorAll("[data-save]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var weightInput = area.querySelector('[data-weight="' + btn.getAttribute("data-save") + '"]');
          var weight = Number(weightInput.value);
          if (isNaN(weight) || weight < 0 || weight > 1) {
            UI.toast("Bobot harus antara 0 dan 1.", "warning");
            return;
          }
          try {
            await SB.updateTable("disease_symptoms", btn.getAttribute("data-save"), { weight: weight });
            if (rule) {
              var conds = await SB.selectTable("rule_conditions", "id", { eq: { rule_id: rule.id, symptom_id: btn.getAttribute("data-symptom") } });
              if (conds[0]) await SB.updateTable("rule_conditions", conds[0].id, { weight: weight });
            }
            notifyChanged();
            UI.toast("Bobot diperbarui.", "success");
          } catch (err) {
            UI.toast(err.message, "error", "Gagal menyimpan bobot");
          }
        });
      });

      area.querySelectorAll("[data-del]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var ok = await UI.confirm({
            title: "Hapus relasi gejala?",
            message: "Gejala ini tidak lagi dihitung untuk penyakit tersebut.",
            confirmText: "Ya, hapus",
            danger: true,
          });
          if (!ok) return;
          try {
            await SB.deleteTable("disease_symptoms", btn.getAttribute("data-del"));
            notifyChanged();
            UI.toast("Relasi dihapus.", "success");
            renderRelationsFor(diseaseId);
          } catch (err) {
            UI.toast(err.message, "error", "Gagal menghapus");
          }
        });
      });

      var addBtn = document.getElementById("add-rel-btn");
      if (addBtn)
        addBtn.addEventListener("click", async function () {
          var symptomId = document.getElementById("add-rel-symptom").value;
          var weight = Number(document.getElementById("add-rel-weight").value);
          if (!symptomId) {
            UI.toast("Pilih gejala terlebih dahulu.", "warning");
            return;
          }
          if (isNaN(weight) || weight < 0 || weight > 1) {
            UI.toast("Bobot harus antara 0 dan 1.", "warning");
            return;
          }
          try {
            await SB.client
              .from("disease_symptoms")
              .upsert({ disease_id: diseaseId, symptom_id: symptomId, weight: weight }, { onConflict: "disease_id,symptom_id" });
            if (rule) {
              await SB.client
                .from("rule_conditions")
                .upsert({ rule_id: rule.id, symptom_id: symptomId, operator: "=", weight: weight }, { onConflict: "rule_id,symptom_id" });
            }
            notifyChanged();
            UI.toast("Relasi ditambahkan.", "success");
            renderRelationsFor(diseaseId);
          } catch (err) {
            UI.toast(err.message, "error", "Gagal menambah relasi");
          }
        });

      var saveRule = document.getElementById("save-rule");
      if (saveRule)
        saveRule.addEventListener("click", async function () {
          try {
            await SB.updateTable("rules", rule.id, { priority: Number(document.getElementById("rule-priority").value) || 100 });
            notifyChanged();
            UI.toast("Prioritas rule disimpan.", "success");
          } catch (err) {
            UI.toast(err.message, "error", "Gagal menyimpan");
          }
        });
    } catch (err) {
      area.innerHTML = UI.alert("danger", "Gagal memuat relasi", UI.escapeHtml(err.message));
    }
  }

  /* ------------------------------------------------------------------ usage */

  async function renderUsage() {
    var existingFilters = panel("usage").querySelector("#usage-provider");
    var provider = existingFilters ? existingFilters.value : "";
    var onlyErrors = existingFilters ? panel("usage").querySelector("#usage-errors").checked : false;

    loadingPanels("usage", "Memuat log AI…");
    try {
      var res = await SB.listUsageLogs({ limit: 60, provider: provider || undefined, onlyErrors: onlyErrors });
      var logs = res.data || [];
      var okCount = logs.filter(function (l) { return l.success; }).length;
      var latencies = logs.filter(function (l) { return l.latency_ms; }).map(function (l) { return l.latency_ms; });
      var avgLatency = latencies.length ? Math.round(latencies.reduce(function (a, b) { return a + b; }, 0) / latencies.length) : 0;

      panel("usage").innerHTML =
        '<div class="stat-mini-grid mb-2">' +
        '<div class="stat-mini"><div class="v">' + logs.length + '</div><div class="l">Log dimuat</div></div>' +
        '<div class="stat-mini"><div class="v">' + okCount + '</div><div class="l">Berhasil</div></div>' +
        '<div class="stat-mini"><div class="v">' + (logs.length - okCount) + '</div><div class="l">Gagal</div></div>' +
        '<div class="stat-mini"><div class="v">' + avgLatency + ' ms</div><div class="l">Rata-rata latensi</div></div>' +
        '<div class="stat-mini"><div class="v">' + (res.count || 0) + '</div><div class="l">Total seluruh log</div></div>' +
        "</div>" +
        '<section class="card"><div class="card-body tight">' +
        '<div class="flex flex-wrap mb-2" style="gap:12px">' +
        '<select class="select" id="usage-provider" style="max-width:200px">' +
        '<option value=""' + (!provider ? " selected" : "") + ">Semua provider</option>" +
        '<option value="gemini"' + (provider === "gemini" ? " selected" : "") + ">Gemini</option>" +
        '<option value="deepseek"' + (provider === "deepseek" ? " selected" : "") + ">DeepSeek</option>" +
        "</select>" +
        '<label class="checkbox-line"><input type="checkbox" id="usage-errors"' + (onlyErrors ? " checked" : "") + "> Hanya yang gagal</label>" +
        '<button class="btn btn-secondary btn-sm" id="usage-refresh" type="button">' + UI.icon("refresh", 15) + "<span>Muat ulang</span></button>" +
        "</div>" +
        (logs.length
          ? '<div class="table-wrap"><table class="table"><thead><tr><th>Waktu</th><th>Provider</th><th>Mode</th><th>Status</th><th>Latensi</th><th>Token</th><th>Error</th></tr></thead><tbody>' +
            logs
              .map(function (l) {
                return (
                  "<tr><td class=\"nowrap small muted\">" + UI.formatDate(l.created_at, { withTime: true }) + "</td>" +
                  "<td>" + UI.providerBadge(l.provider) + "</td>" +
                  '<td class="small">' + UI.escapeHtml(l.mode || "–") + "</td>" +
                  '<td><span class="badge ' + (l.success ? "success" : "danger") + '">' + (l.success ? "OK" : "GAGAL") + (l.http_status ? " " + l.http_status : "") + "</span></td>" +
                  '<td class="num">' + (l.latency_ms ? l.latency_ms + " ms" : "–") + "</td>" +
                  '<td class="num">' + (l.total_tokens || "–") + "</td>" +
                  '<td class="small muted" style="max-width:260px"><span class="truncate" style="display:block;max-width:260px">' + UI.escapeHtml(l.error || "–") + "</span></td></tr>"
                );
              })
              .join("") +
            "</tbody></table></div>"
          : UI.emptyState("zap", "Belum ada log penggunaan AI", "Log akan muncul di sini setelah Edge Functions Gemini/DeepSeek di-deploy dan dipakai.")) +
        "</div></section>";

      var provSel = document.getElementById("usage-provider");
      provSel.addEventListener("change", renderUsage);
      var errCheck = document.getElementById("usage-errors");
      errCheck.addEventListener("change", renderUsage);
      document.getElementById("usage-refresh").addEventListener("click", renderUsage);
    } catch (err) {
      panel("usage").innerHTML = UI.alert("danger", "Gagal memuat log", UI.escapeHtml(err.message));
    }
  }

  /* ------------------------------------------------------------ import CSV */

  function parseCSV(text) {
    var rows = [];
    var row = [];
    var field = "";
    var inQ = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else field += c;
      } else if (c === '"') inQ = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c !== "\r") field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.length > 1; });
  }

  function aggregateRows(objects) {
    var groups = {};
    objects.forEach(function (r) {
      if (!groups[r.Disease]) groups[r.Disease] = [];
      groups[r.Disease].push(r);
    });

    return Object.keys(groups).map(function (name) {
      var items = groups[name];
      var n = items.length;
      var stats = {};
      SYMPTOM_META.forEach(function (s) {
        var yes = items.filter(function (r) { return r[s.name] === 1; }).length;
        stats[s.name] = { n: n, yes: yes, p: +((yes + 1) / (n + 2)).toFixed(4) };
      });
      var ages = items.map(function (r) { return Number(r.Age); }).filter(function (a) { return !isNaN(a); });
      var mean = ages.reduce(function (a, b) { return a + b; }, 0) / (ages.length || 1);
      var variance = ages.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (ages.length || 1);
      var count = function (key, value) { return items.filter(function (r) { return r[key] === value; }).length; };

      return {
        name: name,
        n: n,
        symptom_stats: stats,
        profile_stats: {
          n: n,
          age: {
            mean: +mean.toFixed(1),
            std: +(Math.sqrt(variance) || 15).toFixed(1),
            min: ages.length ? Math.min.apply(null, ages) : 0,
            max: ages.length ? Math.max.apply(null, ages) : 0,
          },
          gender: { Male: count("Gender", "Male"), Female: count("Gender", "Female") },
          bp: { Low: count("Blood Pressure", "Low"), Normal: count("Blood Pressure", "Normal"), High: count("Blood Pressure", "High") },
          chol: { Low: count("Cholesterol Level", "Low"), Normal: count("Cholesterol Level", "Normal"), High: count("Cholesterol Level", "High") },
          outcome: { Positive: count("Outcome Variable", "Positive"), Negative: count("Outcome Variable", "Negative") },
        },
      };
    });
  }

  function renderImport() {
    panel("import").innerHTML =
      '<section class="card mb-3"><div class="card-head"><h3>Import dataset CSV</h3>' +
      '<div class="card-head-actions"><span class="badge">Kaggle: Disease Symptoms and Patient Profile</span></div></div>' +
      '<div class="card-body">' +
      '<div class="file-drop" id="drop-zone">' + UI.icon("upload", 26) +
      "<div class=\"mt-1\"><strong>Klik untuk memilih berkas CSV</strong> atau tarik berkas ke sini</div>" +
      '<div class="xsmall muted mt-1">Kolom diharapkan: Disease, Fever, Cough, Fatigue, Difficulty Breathing, Age, Gender, Blood Pressure, Cholesterol Level, Outcome Variable</div>' +
      '<input type="file" id="csv-input" accept=".csv,text/csv" class="sr-only">' +
      "</div>" +
      '<div id="import-report" class="mt-2"></div>' +
      "</div></section>" +
      '<div class="disclaimer-box">Proses: validasi → pembersihan → normalisasi → ekstraksi penyakit/gejala/relasi → upsert ke Supabase. Data yang sudah ada akan diperbarui (bukan diduplikasi).</div>';

    var zone = document.getElementById("drop-zone");
    var input = document.getElementById("csv-input");
    zone.addEventListener("click", function () { input.click(); });
    zone.addEventListener("dragover", function (e) {
      e.preventDefault();
      zone.classList.add("dragover");
    });
    zone.addEventListener("dragleave", function () {
      zone.classList.remove("dragover");
    });
    zone.addEventListener("drop", function (e) {
      e.preventDefault();
      zone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });
    input.addEventListener("change", function () {
      if (input.files[0]) handleFile(input.files[0]);
    });
  }

  async function handleFile(file) {
    var report = document.getElementById("import-report");
    if (!/\.csv$/i.test(file.name)) {
      report.innerHTML = UI.alert("danger", "Format tidak didukung", "Pilih berkas .csv");
      return;
    }
    report.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Membaca berkas…</span></div>';

    var text;
    try {
      text = await file.text();
    } catch (err) {
      report.innerHTML = UI.alert("danger", "Gagal membaca berkas", UI.escapeHtml(err.message));
      return;
    }

    var rowsRaw = parseCSV(text);
    if (rowsRaw.length < 2) {
      report.innerHTML = UI.alert("danger", "CSV kosong", "Berkas tidak berisi data yang dapat diproses.");
      return;
    }

    var header = rowsRaw[0].map(function (h) { return h.trim(); });
    var required = ["Disease", "Fever", "Cough", "Fatigue", "Difficulty Breathing", "Age", "Gender", "Blood Pressure", "Cholesterol Level", "Outcome Variable"];
    var missing = required.filter(function (col) { return header.indexOf(col) === -1; });
    if (missing.length) {
      report.innerHTML = UI.alert("danger", "Kolom tidak lengkap", "Kolom berikut tidak ditemukan: <strong>" + UI.escapeHtml(missing.join(", ")) + "</strong>");
      return;
    }

    var valid = [];
    var invalid = 0;
    rowsRaw.slice(1).forEach(function (cells) {
      if (cells.length !== header.length) { invalid++; return; }
      var obj = {};
      header.forEach(function (h, i) { obj[h] = (cells[i] || "").trim(); });
      if (!obj.Disease) { invalid++; return; }
      var bool = function (v) { return v === "Yes" ? 1 : v === "No" ? 0 : null; };
      SYMPTOM_META.forEach(function (s) {
        obj[s.name] = bool(obj[s.name]);
      });
      obj.Age = Number(obj.Age);
      valid.push(obj);
    });

    if (!valid.length) {
      report.innerHTML = UI.alert("danger", "Tidak ada baris valid", invalid + " baris tidak valid.");
      return;
    }

    var groups = aggregateRows(valid);
    report.innerHTML =
      UI.alert("info", "Memproses " + valid.length + " baris…", "Meng-upsert " + groups.length + " penyakit ke Supabase. Mohon tunggu.") +
      '<div class="progress-thin mt-2"><span id="import-progress" style="width:10%"></span></div>';

    var progress = document.getElementById("import-progress");
    var setProgress = function (p) { if (progress) progress.style.width = Math.min(100, p) + "%"; };

    try {
      setProgress(20);
      var existingDiseases = await SB.selectTable("diseases", "id,name,category,description,prevention");
      var byName = {};
      existingDiseases.forEach(function (d) { byName[d.name] = d; });

      var diseaseRows = groups.map(function (g) {
        var ex = byName[g.name];
        return {
          name: g.name,
          profile_stats: g.profile_stats,
          category: ex ? ex.category : null,
          description: ex ? ex.description : null,
          prevention: ex ? ex.prevention : null,
        };
      });
      var upsertedDiseases = await SB.client.from("diseases").upsert(diseaseRows, { onConflict: "name" }).select("id,name");
      if (upsertedDiseases.error) throw new Error(upsertedDiseases.error.message);
      setProgress(45);

      var symptomRows = SYMPTOM_META.map(function (s) {
        return { name: s.name, name_local: s.name_local, category: s.category, icon: s.icon };
      });
      var upsertedSymptoms = await SB.client.from("symptoms").upsert(symptomRows, { onConflict: "name" }).select("id,name");
      if (upsertedSymptoms.error) throw new Error(upsertedSymptoms.error.message);
      setProgress(60);

      var symptomIdByName = {};
      upsertedSymptoms.data.forEach(function (s) { symptomIdByName[s.name] = s.id; });
      var diseaseIdByName = {};
      upsertedDiseases.data.forEach(function (d) { diseaseIdByName[d.name] = d.id; });

      var relationRows = [];
      groups.forEach(function (g) {
        SYMPTOM_META.forEach(function (s) {
          var stat = g.symptom_stats[s.name];
          if (stat && stat.p >= 0.5) {
            relationRows.push({
              disease_id: diseaseIdByName[g.name],
              symptom_id: symptomIdByName[s.name],
              weight: stat.p,
            });
          }
        });
      });
      if (relationRows.length) {
        var upsertedRelations = await SB.client
          .from("disease_symptoms")
          .upsert(relationRows, { onConflict: "disease_id,symptom_id" })
          .select("id");
        if (upsertedRelations.error) throw new Error(upsertedRelations.error.message);
      }
      setProgress(78);

      var existingRules = await SB.selectTable("rules", "id,disease_id,rule_name");
      var ruleByDisease = {};
      existingRules.forEach(function (r) { ruleByDisease[r.disease_id] = r; });
      var missingRules = [];
      groups.forEach(function (g, i) {
        var diseaseId = diseaseIdByName[g.name];
        if (!ruleByDisease[diseaseId]) {
          missingRules.push({ disease_id: diseaseId, rule_name: "RULE-AUTO-" + String(i + 1).padStart(3, "0"), priority: 500 });
        }
      });
      if (missingRules.length) {
        var insertedRules = await SB.client.from("rules").insert(missingRules).select("id,disease_id");
        if (insertedRules.error) throw new Error(insertedRules.error.message);
        insertedRules.data.forEach(function (r) { ruleByDisease[r.disease_id] = r; });
      }
      setProgress(90);

      var conditionRows = relationRows.map(function (r) {
        var rule = ruleByDisease[r.disease_id];
        return {
          rule_id: rule ? rule.id : null,
          symptom_id: r.symptom_id,
          operator: "=",
          weight: r.weight,
        };
      }).filter(function (r) { return r.rule_id; });

      if (conditionRows.length) {
        var upsertedConditions = await SB.client
          .from("rule_conditions")
          .upsert(conditionRows, { onConflict: "rule_id,symptom_id" })
          .select("id");
        if (upsertedConditions.error) throw new Error(upsertedConditions.error.message);
      }
      setProgress(100);

      await SB.logDatasetImport({
        filename: file.name,
        rows_total: rowsRaw.length - 1,
        rows_valid: valid.length,
        rows_invalid: invalid,
        diseases_upserted: diseaseRows.length,
        symptoms_upserted: symptomRows.length,
        relationships_upserted: relationRows.length,
        errors: [],
      }).catch(function () {});

      notifyChanged();
      state.diseases = [];
      state.symptoms = [];

      report.innerHTML = UI.alert(
        "success",
        "Import selesai",
        "<ul style=\"margin:6px 0 0;padding-left:18px\">" +
          "<li>Baris diproses: <strong>" + valid.length + "</strong> valid, " + invalid + " tidak valid</li>" +
          "<li>Penyakit di-upsert: <strong>" + diseaseRows.length + "</strong></li>" +
          "<li>Gejala di-upsert: <strong>" + symptomRows.length + "</strong></li>" +
          "<li>Relasi penyakit-gejala: <strong>" + relationRows.length + "</strong></li>" +
          "<li>Rule baru: <strong>" + missingRules.length + "</strong></li>" +
        "</ul>"
      );
      state.loaded.stats = false;
      state.loaded.diseases = false;
      state.loaded.relations = false;
    } catch (err) {
      report.innerHTML = UI.alert("danger", "Import gagal", UI.escapeHtml(err.message));
    }
  }

  /* ------------------------------------------------------------------- init */

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    var profile = await Auth.requireAdmin();
    if (!profile) return;
    UI.mountShell({ page: "admin", title: "Admin Panel", subtitle: "Basis pengetahuan & operasional" });
    UI.hydrateIcons(document);

    document.getElementById("admin-tabs").addEventListener("click", function (e) {
      var tab = e.target.closest("[data-tab]");
      if (tab) switchTab(tab.getAttribute("data-tab"));
    });

    document.getElementById("refresh-all").addEventListener("click", function () {
      Object.keys(state.loaded).forEach(function (k) {
        state.loaded[k] = false;
      });
      state.diseases = [];
      state.symptoms = [];
      notifyChanged();
      switchTab(state.active);
      UI.toast("Data dimuat ulang.", "info");
    });

    switchTab("stats");
  }

  init();
})();
