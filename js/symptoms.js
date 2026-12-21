/* ============================================================================
   Aplikasi Kesehatan — symptoms.js
   Jelajah gejala: pencarian, filter kategori & status pilihan, kartu gejala,
   modal detail (deskripsi + penyakit terkait), dan pemilihan gejala.
   ============================================================================ */

(function () {
  "use strict";

  var state = {
    symptoms: [],
    diseaseById: {},
    relationsBySymptom: {},
    category: "all",
    status: "all",
    search: "",
  };

  var els = {};

  function selectedSet() {
    var ids = UI.picks.get();
    var valid = {};
    state.symptoms.forEach(function (s) {
      valid[s.id] = true;
    });
    return new Set(ids.filter(function (id) {
      return valid[id];
    }));
  }

  function diseaseCount(symptomId) {
    return (state.relationsBySymptom[symptomId] || []).length;
  }

  function filtered() {
    var q = state.search.toLowerCase();
    var selected = selectedSet();
    return state.symptoms.filter(function (s) {
      if (state.category !== "all" && s.category !== state.category) return false;
      if (state.status === "selected" && !selected.has(s.id)) return false;
      if (state.status === "unselected" && selected.has(s.id)) return false;
      if (q) {
        var hay = (s.name + " " + (s.name_local || "") + " " + (s.category || "")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderCards() {
    var selected = selectedSet();
    var list = filtered();
    var grid = els.grid;
    var empty = els.empty;

    if (!list.length) {
      grid.innerHTML = "";
      empty.innerHTML = UI.emptyState(
        "search",
        "Tidak ada gejala yang cocok",
        "Coba ubah kata kunci atau filter yang digunakan."
      );
      return;
    }
    empty.innerHTML = "";

    grid.innerHTML = list
      .map(function (s) {
        var isSelected = selected.has(s.id);
        var count = diseaseCount(s.id);
        return (
          '<article class="symptom-card' + (isSelected ? " selected" : "") + '" data-id="' + UI.escapeHtml(s.id) + '" tabindex="0" role="button" aria-pressed="' + isSelected + '">' +
          '<span class="select-mark">' + UI.icon("check", 14) + "</span>" +
          '<div class="s-name">' + UI.escapeHtml(s.name_local || s.name) + "</div>" +
          '<div class="s-local">' + UI.escapeHtml(s.name) + "</div>" +
          '<div class="s-meta"><span class="s-cat">' + UI.escapeHtml(s.category || "Umum") + "</span>" +
          '<span class="xsmall muted">' + (count ? "Terkait " + count + " penyakit" : "Belum ada relasi penyakit") + "</span></div>" +
          '<div class="s-foot"><button class="btn btn-secondary btn-sm" data-action="detail">Detail</button></div>' +
          "</article>"
        );
      })
      .join("");
  }

  function renderSelectedSummary() {
    var selected = selectedSet();
    var container = els.summary;
    var btn = els.continueBtn;

    Array.prototype.forEach.call(document.querySelectorAll(".symptom-card"), function (card) {
      var isSelected = selected.has(card.getAttribute("data-id"));
      card.classList.toggle("selected", isSelected);
      card.setAttribute("aria-pressed", String(isSelected));
    });

    btn.disabled = selected.size === 0;

    if (!selected.size) {
      container.innerHTML = "";
      return;
    }

    var names = state.symptoms
      .filter(function (s) {
        return selected.has(s.id);
      })
      .map(function (s) {
        return (
          '<span class="selected-pill">' + UI.escapeHtml(s.name_local || s.name) +
          '<button data-remove="' + UI.escapeHtml(s.id) + '" aria-label="Hapus ' + UI.escapeHtml(s.name_local || s.name) + '">' +
          UI.icon("x", 13) + "</button></span>"
        );
      });

    container.innerHTML =
      '<div class="card"><div class="card-body tight">' +
      '<div class="flex-between mb-1"><span class="small strong">' + selected.size + " gejala dipilih</span>" +
      '<button class="btn btn-ghost btn-xs small" id="clear-picks">Bersihkan</button></div>' +
      '<div class="chip-row">' + names.join("") + "</div></div></div>";

    container.querySelectorAll("[data-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        UI.picks.toggle(b.getAttribute("data-remove"));
        renderCards();
        renderSelectedSummary();
      });
    });
    var clearBtn = document.getElementById("clear-picks");
    if (clearBtn)
      clearBtn.addEventListener("click", function () {
        UI.picks.clear();
        renderCards();
        renderSelectedSummary();
      });
  }

  function renderCategoryChips() {
    var categories = [];
    state.symptoms.forEach(function (s) {
      if (s.category && categories.indexOf(s.category) === -1) categories.push(s.category);
    });
    categories.sort();

    els.categoryChips.innerHTML =
      '<button class="chip active" data-category="all">Semua kategori</button>' +
      categories
        .map(function (c) {
          return '<button class="chip" data-category="' + UI.escapeHtml(c) + '">' + UI.escapeHtml(c) + "</button>";
        })
        .join("");

    els.categoryChips.querySelectorAll("[data-category]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        els.categoryChips.querySelectorAll("[data-category]").forEach(function (c) {
          c.classList.remove("active");
        });
        chip.classList.add("active");
        state.category = chip.getAttribute("data-category");
        renderCards();
      });
    });
  }

  function openDetail(symptom) {
    var relations = (state.relationsBySymptom[symptom.id] || [])
      .slice()
      .sort(function (a, b) {
        return Number(b.weight) - Number(a.weight);
      });

    var diseasesHtml = relations.length
      ? '<div class="stack-sm">' +
        relations
          .map(function (r) {
            var d = state.diseaseById[r.disease_id];
            var name = d ? d.name : r.diseases ? r.diseases.name : "Penyakit";
            var pct = Math.round(Number(r.weight) * 100);
            return (
              '<div><div class="flex-between mb-0"><span class="small">' + UI.escapeHtml(name) + "</span>" +
              '<span class="xsmall muted">bobot ' + Number(r.weight).toFixed(2) + " · " + pct + "%</span></div>" +
              '<div class="progress-thin"><span style="width:' + pct + '%"></span></div></div>'
            );
          })
          .join("") +
        "</div>"
      : '<p class="muted small">Belum ada relasi penyakit pada basis pengetahuan untuk gejala ini.</p>';

    var body =
      '<dl class="detail-list">' +
      "<div class=\"detail-row\"><dt>Nama</dt><dd>" + UI.escapeHtml(symptom.name) + "</dd></div>" +
      "<div class=\"detail-row\"><dt>Nama tampilan</dt><dd>" + UI.escapeHtml(symptom.name_local || symptom.name) + "</dd></div>" +
      "<div class=\"detail-row\"><dt>Kategori</dt><dd>" + (symptom.category ? '<span class="badge">' + UI.escapeHtml(symptom.category) + "</span>" : "–") + "</dd></div>" +
      "<div class=\"detail-row\"><dt>Deskripsi</dt><dd>" + (symptom.description ? UI.escapeHtml(symptom.description) : "–") + "</dd></div>" +
      "</dl>" +
      '<div class="section-label">Penyakit terkait</div>' +
      diseasesHtml +
      '<div class="disclaimer-box mt-3">Bobot menunjukkan probabilitas gejala muncul pada penyakit tersebut menurut dataset edukatif, bukan diagnosis.</div>';

    var handle = UI.modal({
      title: symptom.name_local || symptom.name,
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
          label: "Pilih gejala ini",
          class: "btn-primary",
          icon: "check",
          onClick: function (h) {
            var isSelected = selectedSet().has(symptom.id);
            if (!isSelected) {
              UI.picks.toggle(symptom.id);
              UI.toast((symptom.name_local || symptom.name) + " ditambahkan ke pilihan.", "success");
            }
            h.close();
            renderCards();
            renderSelectedSummary();
          },
        },
      ],
    });
    return handle;
  }

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    UI.mountShell({ page: "symptoms", title: "Gejala", subtitle: "Basis pengetahuan gejala" });
    UI.hydrateIcons(document);

    els.grid = document.getElementById("symptom-grid");
    els.empty = document.getElementById("empty-state");
    els.summary = document.getElementById("selected-summary");
    els.continueBtn = document.getElementById("continue-btn");
    els.categoryChips = document.getElementById("category-chips");

    els.grid.innerHTML = '<div class="loading-block" style="grid-column:1/-1"><div class="spinner"></div><span>Memuat gejala…</span></div>';

    var kb;
    try {
      kb = await SB.loadKnowledgeBase();
    } catch (err) {
      document.getElementById("page-alert").innerHTML = UI.alert("danger", "Gagal memuat data", UI.escapeHtml(err.message));
      els.grid.innerHTML = "";
      return;
    }

    state.symptoms = kb.symptoms || [];
    kb.diseases.forEach(function (d) {
      state.diseaseById[d.id] = d;
    });
    state.relationsBySymptom = {};
    (kb.relations || []).forEach(function (r) {
      if (!state.relationsBySymptom[r.symptom_id]) state.relationsBySymptom[r.symptom_id] = [];
      state.relationsBySymptom[r.symptom_id].push(r);
    });

    renderCategoryChips();
    renderCards();
    renderSelectedSummary();

    document.getElementById("search").addEventListener(
      "input",
      UI.debounce(function (e) {
        state.search = e.target.value.trim();
        renderCards();
      }, 200)
    );

    document.getElementById("status-chips").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-status]");
      if (!chip) return;
      this.querySelectorAll("[data-status]").forEach(function (c) {
        c.classList.remove("active");
      });
      chip.classList.add("active");
      state.status = chip.getAttribute("data-status");
      renderCards();
    });

    els.grid.addEventListener("click", function (e) {
      var card = e.target.closest(".symptom-card");
      if (!card) return;
      var id = card.getAttribute("data-id");
      var symptom = state.symptoms.find(function (s) {
        return s.id === id;
      });
      if (!symptom) return;
      if (e.target.closest('[data-action="detail"]')) {
        e.stopPropagation();
        openDetail(symptom);
        return;
      }
      var list = UI.picks.toggle(id);
      var isSelected = list.indexOf(id) !== -1;
      card.classList.toggle("selected", isSelected);
      card.setAttribute("aria-pressed", String(isSelected));
      UI.toast(
        (symptom.name_local || symptom.name) + (isSelected ? " dipilih" : " dihapus dari pilihan"),
        isSelected ? "success" : "info"
      );
      renderSelectedSummary();
    });

    els.grid.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var card = e.target.closest(".symptom-card");
      if (!card) return;
      e.preventDefault();
      card.click();
    });

    els.continueBtn.addEventListener("click", function () {
      location.href = "diagnosis.html";
    });
  }

  init();
})();
