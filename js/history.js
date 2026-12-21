/* ============================================================================
   Aplikasi Kesehatan — history.js
   Riwayat diagnosis: daftar + pencarian + muat lebih banyak, modal detail
   lengkap (hasil pakar, gejala, profil, analisis AI, catatan), hapus, dan
   pembaruan realtime antar perangkat.
   ============================================================================ */

(function () {
  "use strict";

  var PAGE_SIZE = 15;

  var state = {
    items: [],
    offset: 0,
    total: 0,
    search: "",
    loading: false,
  };

  var els = {};

  function aiBadges(item) {
    var out = "";
    out += item.gemini_analysis ? '<span class="badge gemini">Gemini</span>' : "";
    out += item.deepseek_analysis ? '<span class="badge deepseek">DeepSeek</span>' : "";
    return out || '<span class="xsmall faint">tanpa analisis AI</span>';
  }

  function renderList() {
    if (!state.items.length && !state.loading) {
      els.list.innerHTML = UI.emptyState(
        "clock",
        state.search ? "Tidak ada riwayat yang cocok" : "Riwayat masih kosong",
        state.search ? "Coba kata kunci lain." : "Jalankan diagnosis pertama Anda — hasilnya otomatis tersimpan di sini.",
        state.search ? "" : '<a class="btn btn-primary" href="diagnosis.html">Mulai diagnosis</a>'
      );
      els.count.textContent = "";
      els.loadMore.innerHTML = "";
      return;
    }

    els.list.innerHTML =
      '<div class="table-wrap"><table class="table">' +
      "<thead><tr><th>Tanggal</th><th>Hasil</th><th>Confidence</th><th>Analisis AI</th><th></th></tr></thead><tbody>" +
      state.items
        .map(function (d) {
          return (
            "<tr>" +
            '<td class="nowrap small muted">' + UI.formatDate(d.created_at, { withTime: true }) + "</td>" +
            '<td><div class="strong">' + UI.escapeHtml(d.result || "Tidak diketahui") + "</div>" +
            '<div class="xsmall muted">' + UI.escapeHtml(profileSummary(d.patient_profile)) + "</div></td>" +
            '<td><span class="badge primary">' + UI.percent(d.confidence || 0) + "</span></td>" +
            "<td>" + aiBadges(d) + "</td>" +
            '<td><div class="td-actions">' +
            '<button class="btn btn-secondary btn-sm" data-open="' + UI.escapeHtml(d.id) + '">Detail</button>' +
            '<button class="btn btn-ghost btn-sm" data-delete="' + UI.escapeHtml(d.id) + '" aria-label="Hapus">' + UI.icon("trash", 15) + "</button>" +
            "</div></td></tr>"
          );
        })
        .join("") +
      "</tbody></table></div>" +
      '<div class="small muted mt-1">Menampilkan ' + state.items.length + " dari " + state.total + " riwayat</div>";

    els.count.textContent = state.total + " total riwayat";

    els.loadMore.innerHTML =
      state.items.length < state.total
        ? '<button class="btn btn-secondary" id="load-more" type="button">Muat lebih banyak</button>'
        : "";
    var moreBtn = document.getElementById("load-more");
    if (moreBtn)
      moreBtn.addEventListener("click", function () {
        loadPage(false);
      });

    els.list.querySelectorAll("[data-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openDetail(btn.getAttribute("data-open"));
      });
    });
    els.list.querySelectorAll("[data-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        removeItem(btn.getAttribute("data-delete"));
      });
    });
  }

  function profileSummary(profile) {
    if (!profile) return "profil tidak tercatat";
    var parts = [];
    if (profile.age) parts.push(profile.age + " th");
    if (profile.gender === "male") parts.push("L");
    else if (profile.gender === "female") parts.push("P");
    return parts.length ? parts.join(" · ") : "profil tidak tercatat";
  }

  async function loadPage(reset) {
    if (state.loading) return;
    state.loading = true;
    if (reset) {
      state.offset = 0;
      els.list.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Memuat riwayat…</span></div>';
    }
    try {
      var res = await SB.listDiagnoses({ limit: PAGE_SIZE, offset: state.offset, search: state.search });
      state.total = res.count || res.data.length;
      state.items = reset ? res.data : state.items.concat(res.data);
      state.offset = state.items.length;
      document.getElementById("page-alert").innerHTML = "";
    } catch (err) {
      if (reset) els.list.innerHTML = "";
      document.getElementById("page-alert").innerHTML = UI.alert("danger", "Gagal memuat riwayat", UI.escapeHtml(err.message));
    } finally {
      state.loading = false;
      renderList();
    }
  }

  async function removeItem(id) {
    var ok = await UI.confirm({
      title: "Hapus riwayat ini?",
      message: "Data hasil diagnosis beserta analisis AI dan relasi gejalanya akan dihapus permanen.",
      confirmText: "Ya, hapus",
      danger: true,
    });
    if (!ok) return;
    try {
      await SB.deleteDiagnosis(id);
      state.items = state.items.filter(function (d) {
        return d.id !== id;
      });
      state.total = Math.max(0, state.total - 1);
      renderList();
      UI.toast("Riwayat dihapus.", "success");
    } catch (err) {
      UI.toast(err.message, "error", "Gagal menghapus");
    }
  }

  function expertHtml(expert) {
    if (!expert || !expert.ranked || !expert.ranked.length) {
      return '<p class="muted small">Detail sistem pakar tidak tersimpan pada riwayat ini.</p>';
    }
    var top = expert.ranked[0];
    var html =
      '<div class="flex-between mb-1"><div><div class="strong" style="font-size:1.1rem">' + UI.escapeHtml(top.disease_name) + "</div>" +
      '<div class="xsmall muted">' + UI.escapeHtml(top.summary || "") + "</div></div>" +
      '<div style="text-align:right"><div style="font-family:var(--font-serif);font-size:1.55rem;font-weight:600;letter-spacing:-.02em;color:var(--primary)">' + UI.percent(top.confidence) + "</div>" +
      '<div class="xsmall muted">confidence</div></div></div>' +
      '<div class="conf-bar"><span style="width:' + Math.min(100, top.relative || top.confidence) + '%"></span></div>';

    html += '<div class="section-label">Gejala cocok</div><div class="match-grid">' +
      (top.matched || []).slice(0, 8)
        .map(function (m) {
          return '<div class="match-line yes">' + UI.icon("check", 15) + UI.escapeHtml(m.name_local || m.name) +
            '<span class="w">bobot ' + Number(m.weight).toFixed(2) + "</span></div>";
        })
        .join("") + "</div>";

    if (top.missing && top.missing.length) {
      html += '<div class="section-label">Gejala belum dipilih</div><div class="match-grid">' +
        (top.missing || []).slice(0, 6)
          .map(function (m) {
            return '<div class="match-line no"><span style="width:15px;height:15px;border:1.5px solid currentColor;border-radius:50%;display:inline-block;flex:none"></span>' +
              UI.escapeHtml(m.name_local || m.name) + '<span class="w">bobot ' + Number(m.weight).toFixed(2) + "</span></div>";
          })
          .join("") + "</div>" +
        (top.missing.length > 6 ? '<div class="xsmall muted mt-1">+' + (top.missing.length - 6) + " gejala lain pada rule ini.</div>" : "");
    }

    html += '<div class="section-label">Mengapa hasil ini muncul?</div><div class="rule-trace">' +
      '<div class="trace-head">' + UI.icon("target", 15) + "Rule " + UI.escapeHtml(top.rule ? top.rule.name : "(tanpa rule)") + "</div>" +
      (top.trace || []).map(function (line) { return "<div>" + UI.escapeHtml(line) + "</div>"; }).join("") +
      "</div>";

    if (expert.ranked.length > 1) {
      html += '<div class="section-label">Kandidat lain</div><div class="rank-list">' +
        expert.ranked.slice(1).map(function (r, i) {
          return '<div class="rank-item"><div class="r-head"><span class="badge">Kemungkinan ' + (i + 2) + "</span>" +
            '<span class="r-name">' + UI.escapeHtml(r.disease_name) + "</span>" +
            '<span class="r-conf">' + UI.percent(r.confidence) + "</span></div>" +
            '<div class="conf-bar muted"><span style="width:' + Math.min(100, r.relative || r.confidence) + '%"></span></div>' +
            '<div class="r-reason">' + UI.escapeHtml(r.summary || "") + "</div></div>";
        }).join("") + "</div>";
    }

    if (expert.red_flags && expert.red_flags.length) {
      html = '<div class="alert danger mb-2">' + UI.icon("alertTriangle", 18) + "<div>Gejala darurat saat diagnosis: <strong>" +
        UI.escapeHtml(expert.red_flags.join(", ")) + "</strong></div></div>" + html;
    }
    return html;
  }

  function analysesHtml(d) {
    function block(provider, text) {
      if (!text) return "";
      return (
        '<div class="section-label">' + provider + "</div>" +
        '<div class="md" style="border:1px solid var(--border);border-radius:var(--radius-sm);padding:14px">' + UI.renderMarkdown(text) + "</div>"
      );
    }
    var html = block("Analisis Gemini AI", d.gemini_analysis) + block("Analisis DeepSeek AI", d.deepseek_analysis);
    if (!html) {
      html =
        '<div class="ai-placeholder card"><span class="big">' + UI.icon("sparkles", 26) + '</span><div>Belum ada analisis AI tersimpan untuk diagnosis ini. ' +
        "Buka halaman <a href=\"diagnosis.html\">diagnosis</a> untuk menjalankan analisis baru.</div></div>";
    }
    return html;
  }

  async function openDetail(id) {
    var handle = UI.modal({
      title: "Detail riwayat",
      size: "wide",
      body: '<div class="loading-block"><div class="spinner"></div><span>Memuat detail…</span></div>',
      actions: [
        { label: "Tutup", class: "btn-secondary", onClick: function (h) { h.close(); } },
      ],
    });

    try {
      var detail = await SB.getDiagnosisDetail(id);
      var d = detail.diagnosis;
      var profile = d.patient_profile || {};
      var profileRow = [
        profile.age ? "Usia: " + profile.age + " tahun" : null,
        profile.gender ? "Jenis kelamin: " + (profile.gender === "male" ? "Laki-laki" : "Perempuan") : null,
        profile.weight ? "Berat: " + profile.weight + " kg" : null,
        profile.height ? "Tinggi: " + profile.height + " cm" : null,
      ].filter(Boolean);

      var symptomsHtml = detail.symptoms.length
        ? '<div class="chip-row">' + detail.symptoms.map(function (s) {
            var name = s.symptoms ? s.symptoms.name_local || s.symptoms.name : "Gejala";
            return '<span class="selected-pill">' + UI.escapeHtml(name) + "</span>";
          }).join("") + "</div>"
        : '<p class="muted small">Relasi gejala tidak tercatat.</p>';

      handle.body.innerHTML =
        '<div class="flex-between flex-wrap mb-2">' +
        "<div><div class=\"strong\" style=\"font-size:1.2rem\">" + UI.escapeHtml(d.result || "Tidak diketahui") + "</div>" +
        '<div class="small muted">' + UI.formatDate(d.created_at, { withTime: true }) + "</div></div>" +
        '<div style="text-align:right"><div style="font-family:var(--font-serif);font-size:1.7rem;font-weight:600;letter-spacing:-.02em;color:var(--primary)">' + UI.percent(d.confidence || 0) + "</div>" +
        '<div class="xsmall muted">confidence</div></div></div>' +
        '<div class="section-label">Gejala yang dipilih</div>' + symptomsHtml +
        '<div class="section-label">Profil pasien</div>' +
        (profileRow.length ? '<div class="chip-row">' + profileRow.map(function (p) { return '<span class="badge">' + UI.escapeHtml(p) + "</span>"; }).join("") + "</div>" : '<p class="muted small">Tidak diisi.</p>') +
        '<div class="section-label">Hasil sistem pakar</div>' + expertHtml(d.expert_system_result) +
        '<div class="section-label">Analisis AI</div>' + analysesHtml(d) +
        '<div class="section-label">Catatan pribadi</div>' +
        '<textarea class="textarea" id="notes" placeholder="Tulis catatan untuk riwayat ini…">' + UI.escapeHtml(d.notes || "") + "</textarea>" +
        '<div class="flex mt-1"><button class="btn btn-secondary btn-sm" id="save-notes" type="button">' + UI.icon("save", 15) + "<span>Simpan catatan</span></button></div>" +
        '<div class="disclaimer-box mt-3">' + UI.escapeHtml(APP_CONFIG.DISCLAIMER) + "</div>";

      handle.box.querySelector(".modal-foot").insertAdjacentHTML(
        "afterbegin",
        '<div class="left"><button class="btn btn-danger btn-sm" id="delete-detail" type="button">' + UI.icon("trash", 15) + "<span>Hapus</span></button> " +
        '<a class="btn btn-secondary btn-sm" href="assistant.html?diagnosis=' + encodeURIComponent(d.id) + '">Diskusikan</a></div>'
      );

      handle.body.querySelector("#save-notes").addEventListener("click", function () {
        var notes = handle.body.querySelector("#notes").value.trim();
        SB.updateDiagnosisNotes(d.id, notes || null)
          .then(function () {
            UI.toast("Catatan disimpan.", "success");
            var item = state.items.find(function (x) { return x.id === d.id; });
            if (item) item.notes = notes;
          })
          .catch(function (err) {
            UI.toast(err.message, "error", "Gagal menyimpan catatan");
          });
      });

      var delBtn = handle.box.querySelector("#delete-detail");
      delBtn.addEventListener("click", async function () {
        var ok = await UI.confirm({
          title: "Hapus riwayat ini?",
          message: "Data hasil diagnosis beserta analisis AI dan relasi gejalanya akan dihapus permanen.",
          confirmText: "Ya, hapus",
          danger: true,
        });
        if (!ok) return;
        try {
          await SB.deleteDiagnosis(d.id);
          state.items = state.items.filter(function (x) { return x.id !== d.id; });
          state.total = Math.max(0, state.total - 1);
          handle.close();
          renderList();
          UI.toast("Riwayat dihapus.", "success");
        } catch (err) {
          UI.toast(err.message, "error", "Gagal menghapus");
        }
      });
    } catch (err) {
      handle.body.innerHTML = UI.alert("danger", "Gagal memuat detail", UI.escapeHtml(err.message));
    }
  }

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    UI.mountShell({ page: "history", title: "Riwayat", subtitle: "Riwayat diagnosis & analisis AI" });
    UI.hydrateIcons(document);

    els.list = document.getElementById("history-list");
    els.loadMore = document.getElementById("load-more-wrap");
    els.count = document.getElementById("result-count");

    await loadPage(true);

    document.getElementById("search").addEventListener(
      "input",
      UI.debounce(function (e) {
        state.search = e.target.value.trim();
        loadPage(true);
      }, 250)
    );

    var open = new URLSearchParams(location.search).get("open");
    if (open) {
      openDetail(open);
      var url = new URL(location.href);
      url.searchParams.delete("open");
      history.replaceState(null, "", url.toString());
    }

    SB.subscribeOwnDiagnoses(session.user.id, function (payload) {
      if (payload.eventType === "INSERT") {
        var item = payload.new || {};
        if (item.user_id === session.user.id && !state.items.some(function (x) { return x.id === item.id; })) {
          UI.toast("Riwayat baru dari perangkat lain.", "info", "Sinkronisasi realtime");
          loadPage(true);
        }
      } else if (payload.eventType === "DELETE") {
        loadPage(true);
      }
    });
  }

  init();
})();
