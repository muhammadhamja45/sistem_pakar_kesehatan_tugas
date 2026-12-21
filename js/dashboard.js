/* ============================================================================
   Aplikasi Kesehatan — dashboard.js
   Ringkasan aktivitas: statistik, diagnosis terakhir, gejala tersering,
   riwayat terbaru, percakapan AI, dan status sinkronisasi realtime.
   ============================================================================ */

(function () {
  "use strict";

  function setText(id, value) {
    var node = document.getElementById(id);
    if (node) node.textContent = value;
  }

  function showError(err) {
    var box = document.getElementById("page-alert");
    if (!box) return;
    var known = /Database belum diinisialisasi/.test(err.message);
    box.innerHTML = known
      ? UI.alert(
          "warning",
          "Database belum siap",
          "Jalankan berkas SQL berikut di Supabase Dashboard → SQL Editor, lalu muat ulang halaman ini:" +
            '<div class="code-block mt-1">supabase/01_schema.sql\nsupabase/02_seed_dataset.sql</div>'
        )
      : UI.alert("danger", "Gagal memuat data", UI.escapeHtml(err.message));
  }

  function renderLastDiagnosis(diag) {
    var box = document.getElementById("last-diagnosis");
    if (!diag) {
      box.innerHTML = UI.emptyState(
        "activity",
        "Belum ada diagnosis",
        "Mulai diagnosis pertama Anda dengan memilih gejala yang dirasakan.",
        '<a class="btn btn-primary" href="diagnosis.html">Mulai diagnosis</a>'
      );
      return;
    }

    var expert = diag.expert_system_result || {};
    var top = (expert.ranked && expert.ranked[0]) || null;
    var matched = (top && top.matched) || [];
    var html =
      '<div class="flex-between mb-1">' +
      "<div><div class=\"strong\" style=\"font-size:1.15rem\">" +
      UI.escapeHtml(diag.result || "Tidak diketahui") +
      "</div>" +
      '<div class="small muted">' + UI.formatDate(diag.created_at, { withTime: true }) + "</div></div>" +
      '<div style="text-align:right"><div style="font-family:var(--font-serif);font-size:1.7rem;font-weight:600;letter-spacing:-.02em;color:var(--primary)">' +
      UI.percent(diag.confidence || 0) +
      '</div><div class="xsmall muted">confidence</div></div>' +
      "</div>" +
      '<div class="conf-bar"><span style="width:' + Math.min(100, Number(diag.confidence) || 0) + '%"></span></div>';

    if (matched.length) {
      html += '<div class="section-label">Gejala yang cocok</div><div class="stack-sm">';
      matched.slice(0, 5).forEach(function (m) {
        html +=
          '<div class="match-line yes">' + UI.icon("check", 15) + UI.escapeHtml(m.name_local || m.name) +
          '<span class="w">bobot ' + Number(m.weight).toFixed(2) + "</span></div>";
      });
      html += "</div>";
    }

    html +=
      '<div class="flex mt-2 flex-wrap">' +
      '<a class="btn btn-primary btn-sm" href="history.html?open=' + encodeURIComponent(diag.id) + '">Lihat detail</a>' +
      '<a class="btn btn-secondary btn-sm" href="diagnosis.html">Diagnosis baru</a>' +
      "</div>";
    box.innerHTML = html;
  }

  function renderTopSymptoms(rows) {
    var box = document.getElementById("top-symptoms");
    if (!rows || !rows.length) {
      box.innerHTML = UI.emptyState("thermometer", "Belum ada catatan gejala", "Gejala yang Anda pilih pada setiap diagnosis akan diringkas di sini.");
      return;
    }
    var counts = {};
    rows.forEach(function (r) {
      var key = r.symptom_id;
      if (!counts[key]) counts[key] = { count: 0, name: r.symptoms ? r.symptoms.name_local || r.symptoms.name : "Gejala" };
      counts[key].count++;
    });
    var list = Object.keys(counts)
      .map(function (k) {
        return counts[k];
      })
      .sort(function (a, b) {
        return b.count - a.count;
      })
      .slice(0, 5);
    var max = list[0].count || 1;

    box.innerHTML = '<div class="stack-sm">' + list
      .map(function (item) {
        return (
          '<div><div class="flex-between mb-0"><span class="small strong">' +
          UI.escapeHtml(item.name) +
          '</span><span class="xsmall muted">' + item.count + "×</span></div>" +
          '<div class="progress-thin"><span style="width:' + Math.round((item.count / max) * 100) + '%"></span></div></div>'
        );
      })
      .join("") + "</div>";
    setText("stat-symptoms", String(Object.keys(counts).length));
  }

  function renderRecentDiagnoses(data) {
    var box = document.getElementById("recent-diagnoses");
    if (!data || !data.length) {
      box.innerHTML = UI.emptyState("clock", "Riwayat masih kosong", "Hasil diagnosis akan otomatis tersimpan di sini.");
      return;
    }
    box.innerHTML = data
      .map(function (d) {
        return (
          '<a class="list-row" href="history.html?open=' + encodeURIComponent(d.id) + '">' +
          '<span class="stat-ico" data-icon="activity"></span>' +
          '<div class="grow"><div class="row-title truncate">' + UI.escapeHtml(d.result || "Tidak diketahui") + "</div>" +
          '<div class="row-sub">' + UI.timeAgo(d.created_at) + "</div></div>" +
          '<span class="badge primary nowrap">' + UI.percent(d.confidence || 0) + "</span>" +
          "</a>"
        );
      })
      .join("");
    UI.hydrateIcons(box);
  }

  function renderRecentConversations(convs) {
    var box = document.getElementById("recent-conversations");
    var list = (convs || []).slice(0, 5);
    if (!list.length) {
      box.innerHTML = UI.emptyState("message", "Belum ada percakapan", "Mulai bertanya kepada Gemini atau DeepSeek melalui halaman AI Assistant.", '<a class="btn btn-primary btn-sm" href="assistant.html">Buka AI Assistant</a>');
      return;
    }
    box.innerHTML = list
      .map(function (c) {
        return (
          '<a class="list-row" href="assistant.html?conversation=' + encodeURIComponent(c.id) + '">' +
          '<span class="stat-ico blue" data-icon="message"></span>' +
          '<div class="grow"><div class="row-title truncate">' + UI.escapeHtml(c.title || "Percakapan") + "</div>" +
          '<div class="row-sub">' + UI.timeAgo(c.updated_at) + "</div></div>" +
          UI.providerBadge(c.provider) +
          "</a>"
        );
      })
      .join("");
    UI.hydrateIcons(box);
  }

  async function loadAll() {
    var widgets = await Promise.all([
      SB.countDiagnoses(),
      SB.countConversations(),
      SB.listOwnDiagnosisSymptomIds(30),
      SB.listDiagnoses({ limit: 5 }),
      SB.listConversations(),
      SB.loadKnowledgeBase(true)
        .then(function (kb) {
          return { diseases: kb.diseases.length, symptoms: kb.symptoms.length };
        })
        .catch(function () {
          return null;
        }),
    ]);

    setText("stat-diagnoses", String(widgets[0]));
    setText("stat-conversations", String(widgets[1]));
    renderTopSymptoms(widgets[2]);
    renderRecentDiagnoses(widgets[3].data);
    renderRecentConversations(widgets[4]);

    var last = widgets[3].data && widgets[3].data[0];
    if (last) {
      setText("stat-last", last.result || "–");
      setText("stat-last-date", UI.formatDate(last.created_at, { withTime: true }));
    }
    renderLastDiagnosis(last || null);

    var kb = widgets[5];
    var kbStatus = document.getElementById("kb-status");
    if (kbStatus) kbStatus.textContent = kb ? kb.diseases + " penyakit · " + kb.symptoms + " gejala" : "tidak tersedia";
    return widgets;
  }

  (async function () {
    var session = await Auth.requireSession();
    if (!session) return;

    var profile = await Auth.getProfile();
    UI.mountShell({ page: "dashboard", title: "Dashboard", subtitle: "Ringkasan aktivitas diagnosis dan AI" });
    UI.hydrateIcons(document);

    var first = String((profile && (profile.full_name || profile.email)) || "Pengguna").trim().split(/\s+/)[0];
    setText("greeting", "Halo, " + first);
    document.getElementById("disclaimer").innerHTML =
      "<strong>Catatan penting:</strong> " + UI.escapeHtml(APP_CONFIG.DISCLAIMER);

    UI.loading.show("Memuat ringkasan…");
    try {
      await loadAll();
    } catch (err) {
      showError(err);
      ["last-diagnosis", "top-symptoms", "recent-diagnoses", "recent-conversations"].forEach(function (id) {
        var node = document.getElementById(id);
        if (node) node.innerHTML = UI.emptyState("alertTriangle", "Data tidak tersedia", "");
      });
    } finally {
      UI.loading.hide();
    }

    SB.subscribeOwnDiagnoses(session.user.id, function (payload) {
      if (payload.eventType === "INSERT") {
        UI.toast("Riwayat diagnosis diperbarui dari perangkat lain.", "info", "Sinkronisasi realtime");
        loadAll().catch(function () {});
      }
    });
  })();
})();
