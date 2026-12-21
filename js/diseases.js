/* ============================================================================
   Aplikasi Kesehatan — diseases.js
   Jelajah penyakit: pencarian, filter kategori, urutan, kartu penyakit, dan
   modal detail (deskripsi, pencegahan, gejala terkait, profil pasien dataset).
   ============================================================================ */

(function () {
  "use strict";

  var state = {
    diseases: [],
    symptomsByDisease: {},
    rulesByDisease: {},
    category: "all",
    sort: "name",
    search: "",
  };

  var els = {};

  function symptomCount(diseaseId) {
    return (state.symptomsByDisease[diseaseId] || []).length;
  }

  function filtered() {
    var q = state.search.toLowerCase();
    var list = state.diseases.filter(function (d) {
      if (state.category !== "all" && d.category !== state.category) return false;
      if (q) {
        var hay = (d.name + " " + (d.category || "") + " " + (d.description || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    if (state.sort === "symptoms") {
      list.sort(function (a, b) {
        return symptomCount(b.id) - symptomCount(a.id) || a.name.localeCompare(b.name);
      });
    } else {
      list.sort(function (a, b) {
        return a.name.localeCompare(b.name);
      });
    }
    return list;
  }

  function renderCards() {
    var list = filtered();
    if (!list.length) {
      els.grid.innerHTML = "";
      els.empty.innerHTML = UI.emptyState("search", "Tidak ada penyakit yang cocok", "Coba ubah kata kunci atau filter kategori.");
      els.count.textContent = "";
      return;
    }
    els.empty.innerHTML = "";
    els.count.textContent = "Menampilkan " + list.length + " dari " + state.diseases.length + " penyakit";

    els.grid.innerHTML = list
      .map(function (d) {
        var count = symptomCount(d.id);
        return (
          '<article class="disease-card" data-id="' + UI.escapeHtml(d.id) + '" tabindex="0" role="button">' +
          '<div class="flex-between"><h3>' + UI.escapeHtml(d.name) + "</h3>" +
          (d.category ? '<span class="badge nowrap">' + UI.escapeHtml(d.category) + "</span>" : "") +
          "</div>" +
          "<p>" + UI.escapeHtml(d.description || "Belum ada deskripsi.") + "</p>" +
          '<div class="d-foot">' +
          '<span class="badge primary">' + count + " gejala</span>" +
          '<button class="btn btn-secondary btn-sm" data-action="detail">Detail</button>' +
          "</div></article>"
        );
      })
      .join("");
  }

  function profileStatsHtml(disease) {
    var stats = disease.profile_stats || {};
    if (!stats || !stats.age || !stats.age.mean) return "";
    var male = stats.gender ? Number(stats.gender.Male || 0) : 0;
    var female = stats.gender ? Number(stats.gender.Female || 0) : 0;
    var total = male + female || 1;
    return (
      '<div class="section-label">Profil pasien pada dataset (n=' + (stats.n || 0) + ")</div>" +
      '<div class="stat-mini-grid">' +
      '<div class="stat-mini"><div class="v">' + Math.round(stats.age.mean) + "</div><div class=\"l\">Rata-rata usia (tahun)</div></div>" +
      '<div class="stat-mini"><div class="v">' + Math.round((male / total) * 100) + "% / " + Math.round((female / total) * 100) + "</div><div class=\"l\">Laki-laki / Perempuan</div></div>" +
      "</div>"
    );
  }

  function openDetail(disease) {
    var relations = (state.symptomsByDisease[disease.id] || []).slice().sort(function (a, b) {
      return Number(b.weight) - Number(a.weight);
    });
    var rule = state.rulesByDisease[disease.id];

    var symptomsHtml = relations.length
      ? '<div class="stack-sm">' +
        relations
          .map(function (r) {
            var name = r.symptoms ? r.symptoms.name_local || r.symptoms.name : "Gejala";
            var pct = Math.round(Number(r.weight) * 100);
            return (
              '<div><div class="flex-between mb-0"><span class="small">' + UI.escapeHtml(name) + "</span>" +
              '<span class="xsmall muted">bobot ' + Number(r.weight).toFixed(2) + " · " + pct + "%</span></div>" +
              '<div class="progress-thin"><span style="width:' + pct + '%"></span></div></div>'
            );
          })
          .join("") +
        "</div>"
      : '<p class="muted small">Belum ada gejala terkait pada basis pengetahuan.</p>';

    var body =
      '<dl class="detail-list">' +
      "<div class=\"detail-row\"><dt>Kategori</dt><dd>" + (disease.category ? '<span class="badge primary">' + UI.escapeHtml(disease.category) + "</span>" : "–") + "</dd></div>" +
      "<div class=\"detail-row\"><dt>Deskripsi</dt><dd>" + UI.escapeHtml(disease.description || "–") + "</dd></div>" +
      "<div class=\"detail-row\"><dt>Pencegahan</dt><dd>" + UI.escapeHtml(disease.prevention || "–") + "</dd></div>" +
      "<div class=\"detail-row\"><dt>Rule sistem pakar</dt><dd>" + (rule ? '<code class="mono">' + UI.escapeHtml(rule.rule_name) + "</code> · prioritas " + UI.escapeHtml(rule.priority) : "–") + "</dd></div>" +
      "</dl>" +
      '<div class="section-label">Gejala terkait</div>' + symptomsHtml +
      profileStatsHtml(disease) +
      '<div class="disclaimer-box mt-3">Informasi ini bersifat edukatif dan berasal dari basis pengetahuan aplikasi. Bukan diagnosis medis dan tidak menggantikan pemeriksaan tenaga kesehatan profesional.</div>';

    UI.modal({
      title: disease.name,
      size: "wide",
      body: body,
      actions: [
        {
          label: "Tutup",
          class: "btn-secondary",
          onClick: function (h) {
            h.close();
          },
        },
        {
          label: "Coba di diagnosis",
          class: "btn-primary",
          icon: "activity",
          onClick: function (h) {
            var picks = UI.picks.get();
            relations
              .filter(function (r) {
                return Number(r.weight) >= 0.6;
              })
              .slice(0, 4)
              .forEach(function (r) {
                if (picks.indexOf(r.symptom_id) === -1) picks.push(r.symptom_id);
              });
            UI.picks.set(picks);
            h.close();
            location.href = "diagnosis.html";
          },
        },
      ],
    });
  }

  function renderCategoryChips() {
    var categories = [];
    state.diseases.forEach(function (d) {
      if (d.category && categories.indexOf(d.category) === -1) categories.push(d.category);
    });
    categories.sort();

    els.categoryChips.innerHTML =
      '<button class="chip active" data-category="all">Semua kategori</button>' +
      categories
        .map(function (c) {
          return '<button class="chip" data-category="' + UI.escapeHtml(c) + '">' + UI.escapeHtml(c) + "</button>";
        })
        .join("");

    els.categoryChips.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-category]");
      if (!chip) return;
      els.categoryChips.querySelectorAll("[data-category]").forEach(function (c) {
        c.classList.remove("active");
      });
      chip.classList.add("active");
      state.category = chip.getAttribute("data-category");
      renderCards();
    });
  }

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    UI.mountShell({ page: "diseases", title: "Penyakit", subtitle: "Basis pengetahuan penyakit" });
    UI.hydrateIcons(document);

    els.grid = document.getElementById("disease-grid");
    els.empty = document.getElementById("empty-state");
    els.count = document.getElementById("result-count");
    els.categoryChips = document.getElementById("category-chips");

    els.grid.innerHTML = '<div class="loading-block" style="grid-column:1/-1"><div class="spinner"></div><span>Memuat penyakit…</span></div>';

    var kb;
    try {
      kb = await SB.loadKnowledgeBase();
    } catch (err) {
      document.getElementById("page-alert").innerHTML = UI.alert("danger", "Gagal memuat data", UI.escapeHtml(err.message));
      els.grid.innerHTML = "";
      return;
    }

    state.diseases = kb.diseases || [];
    kb.relations.forEach(function (r) {
      if (!state.symptomsByDisease[r.disease_id]) state.symptomsByDisease[r.disease_id] = [];
      state.symptomsByDisease[r.disease_id].push(r);
    });
    (kb.rules || []).forEach(function (rule) {
      state.rulesByDisease[rule.disease_id] = rule;
    });

    renderCategoryChips();
    renderCards();

    document.getElementById("search").addEventListener(
      "input",
      UI.debounce(function (e) {
        state.search = e.target.value.trim();
        renderCards();
      }, 200)
    );

    document.getElementById("sort-chips").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-sort]");
      if (!chip) return;
      this.querySelectorAll("[data-sort]").forEach(function (c) {
        c.classList.remove("active");
      });
      chip.classList.add("active");
      state.sort = chip.getAttribute("data-sort");
      renderCards();
    });

    els.grid.addEventListener("click", function (e) {
      var card = e.target.closest(".disease-card");
      if (!card) return;
      var disease = state.diseases.find(function (d) {
        return d.id === card.getAttribute("data-id");
      });
      if (disease) openDetail(disease);
    });

    els.grid.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var card = e.target.closest(".disease-card");
      if (!card) return;
      e.preventDefault();
      card.click();
    });
  }

  init();
})();
