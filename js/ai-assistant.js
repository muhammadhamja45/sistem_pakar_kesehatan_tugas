/* ============================================================================
   Aplikasi Kesehatan — ai-assistant.js
   Chat assistant: pilih Gemini / DeepSeek / Both, balasan berdampingan,
   riwayat tersimpan di Supabase, sinkronisasi realtime antar perangkat,
   dan konteks opsional dari riwayat diagnosis.
   ============================================================================ */

(function () {
  "use strict";

  var state = {
    conversations: [],
    activeConversation: null,
    messages: [],
    renderedIds: {},
    provider: "both",
    contextSummary: null,
    contextDiagnosis: null,
    pending: {},
    sending: false,
    channel: null,
    lastToastedId: null,
  };

  var els = {};

  /* --------------------------------------------------------------- rendering */

  function providerMeta(provider) {
    return provider === "gemini"
      ? { name: "Gemini AI", short: "Gemini", letter: "G", cls: "gemini" }
      : { name: "DeepSeek AI", short: "DeepSeek", letter: "D", cls: "deepseek" };
  }

  function buildGroups() {
    var groups = [];
    state.messages.forEach(function (m) {
      if (m.role === "system") return;
      if (m.role === "user") {
        groups.push({ user: m, assistants: [] });
      } else {
        if (!groups.length) groups.push({ user: null, assistants: [] });
        groups[groups.length - 1].assistants.push(m);
      }
    });
    return groups;
  }

  function paneHtml(provider, contentHtml, metaHtml) {
    var meta = providerMeta(provider);
    return (
      '<div class="ai-pane" data-provider="' + provider + '">' +
      '<div class="ai-pane-label ' + meta.cls + '"><span class="dot"></span>' + meta.short + "</div>" +
      '<div class="chat-bubble">' + contentHtml + "</div>" +
      (metaHtml ? '<div class="bubble-meta">' + metaHtml + "</div>" : "") +
      "</div>"
    );
  }

  function renderChat() {
    var body = els.body;
    var groups = buildGroups();
    var pendingProviders = Object.keys(state.pending);

    if (!groups.length && !pendingProviders.length) {
      body.innerHTML = renderWelcome();
      wireWelcome(body);
      return;
    }

    var html = groups
      .map(function (group, gi) {
        var out = "";
        if (group.user) {
          out +=
            '<div class="msg-group user"><div class="chat-bubble">' +
            UI.escapeHtml(group.user.content) +
            '</div><div class="bubble-meta">' + UI.formatDate(group.user.created_at, { withTime: true }) + "</div></div>";
        }

        var isLastGroup = gi === groups.length - 1;
        var pendingForGroup = isLastGroup ? pendingProviders : [];
        var paneCount = group.assistants.length + pendingForGroup.length;

        if (group.assistants.length || pendingForGroup.length) {
          var panes = group.assistants
            .map(function (m) {
              return paneHtml(
                m.provider,
                '<div class="md">' + UI.renderMarkdown(m.content) + "</div>",
                UI.providerLabel(m.provider) + " · " + UI.formatDate(m.created_at, { withTime: true }) + (m.model ? " · " + UI.escapeHtml(m.model) : "")
              );
            })
            .join("");

          pendingForGroup.forEach(function (provider) {
            var pending = state.pending[provider];
            var meta = providerMeta(provider);
            if (pending.status === "loading") {
              panes += paneHtml(
                provider,
                '<div class="typing-dots"><span></span><span></span><span></span></div><div class="xsmall muted mt-1">' +
                  meta.name + " sedang menyusun jawaban…</div>",
                null
              );
            } else {
              panes += paneHtml(
                provider,
                '<div class="alert danger" style="padding:10px 12px"><div><div class="alert-title">' +
                  meta.name + " tidak dapat menjawab saat ini</div><div>" + UI.escapeHtml(pending.error || "Silakan coba lagi.") + "</div></div></div>" +
                  '<div class="mt-1"><button class="btn btn-secondary btn-sm" type="button" data-retry="' + provider + '">Coba lagi</button></div>',
                null
              );
            }
          });

          out +=
            '<div class="msg-group assistant' + (paneCount > 1 ? " wide" : "") + '">' +
            (paneCount > 1 ? '<div class="ai-duo">' + panes + "</div>" : panes) +
            "</div>";
        }
        return out;
      })
      .join("");

    body.innerHTML = html;
    body.querySelectorAll("[data-retry]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        retryProvider(btn.getAttribute("data-retry"));
      });
    });
    scrollToBottom();
  }

  function renderWelcome() {
    var suggestions = [
      "Saya mengalami demam dan batuk selama tiga hari. Apa artinya?",
      "Gejala apa saja yang perlu saya perhatikan?",
      "Apa langkah berikutnya yang sebaiknya saya lakukan?",
    ];
    return (
      '<div class="empty">' +
      '<span class="empty-ico">' + UI.icon("sparkles", 26) + "</span>" +
      "<h3>Mulai percakapan dengan AI</h3>" +
      "<p>Pilih provider di atas — Gemini, DeepSeek, atau keduanya — lalu kirim pertanyaan. Semua balasan mengacu pada konteks sistem pakar bila tersedia.</p>" +
      '<div class="chip-row mt-2" style="justify-content:center">' +
      suggestions
        .map(function (s) {
          return '<button class="chip" type="button" data-suggestion="' + UI.escapeHtml(s) + '">' + UI.escapeHtml(s) + "</button>";
        })
        .join("") +
      "</div></div>"
    );
  }

  function wireWelcome(root) {
    root.querySelectorAll("[data-suggestion]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        els.input.value = chip.getAttribute("data-suggestion");
        els.input.focus();
      });
    });
  }

  function scrollToBottom() {
    if (els.body) els.body.scrollTop = els.body.scrollHeight;
  }

  /* ----------------------------------------------------------- conversations */

  function renderConversationList() {
    if (!state.conversations.length) {
      els.list.innerHTML = UI.emptyState("message", "Belum ada percakapan", "Percakapan baru muncul setelah Anda mengirim pesan pertama.");
      return;
    }
    els.list.innerHTML = state.conversations
      .map(function (c) {
        var active = state.activeConversation && c.id === state.activeConversation.id;
        return (
          '<div class="conv-item' + (active ? " active" : "") + '" data-id="' + UI.escapeHtml(c.id) + '" role="button" tabindex="0">' +
          '<div class="flex-between"><div class="c-title">' + UI.escapeHtml(c.title || "Percakapan") + "</div>" +
          '<button class="btn btn-ghost btn-sm" data-delete="' + UI.escapeHtml(c.id) + '" aria-label="Hapus percakapan" title="Hapus">' +
          UI.icon("trash", 14) + "</button></div>" +
          '<div class="c-sub">' + UI.providerLabel(c.provider) + " · " + UI.timeAgo(c.updated_at) + "</div></div>"
        );
      })
      .join("");

    els.list.querySelectorAll(".conv-item").forEach(function (item) {
      item.addEventListener("click", function (e) {
        if (e.target.closest("[data-delete]")) return;
        openConversation(item.getAttribute("data-id"));
      });
      item.addEventListener("keydown", function (e) {
        if (e.key === "Enter") openConversation(item.getAttribute("data-id"));
      });
    });

    els.list.querySelectorAll("[data-delete]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        deleteConversation(btn.getAttribute("data-delete"));
      });
    });
  }

  async function deleteConversation(id) {
    var ok = await UI.confirm({
      title: "Hapus percakapan?",
      message: "Seluruh pesan pada percakapan ini akan dihapus permanen dari akun Anda.",
      confirmText: "Ya, hapus",
      danger: true,
    });
    if (!ok) return;
    try {
      await SB.deleteConversation(id);
      state.conversations = state.conversations.filter(function (c) {
        return c.id !== id;
      });
      if (state.activeConversation && state.activeConversation.id === id) {
        startNewChat();
      }
      renderConversationList();
      UI.toast("Percakapan dihapus.", "success");
    } catch (err) {
      UI.toast(err.message, "error", "Gagal menghapus");
    }
  }

  var DEFAULT_HINT =
    "AI hanya membahas topik kesehatan (gejala, penyakit, pencegahan, hasil sistem pakar). Hasil utama tetap berasal dari sistem pakar — AI bersifat edukatif dan bukan diagnosis medis.";

  async function loadConversationContext(conversation) {
    state.contextDiagnosis = null;
    state.contextSummary = null;
    els.hint.textContent = DEFAULT_HINT;

    var diagnosisId = conversation && conversation.diagnosis_id;
    if (!diagnosisId) {
      renderContextHint();
      return;
    }
    try {
      var detail = await SB.getDiagnosisDetail(diagnosisId);
      state.contextDiagnosis = detail;
      var expert = detail.diagnosis.expert_system_result || {};
      var top = expert.ranked && expert.ranked[0] ? expert.ranked[0] : null;
      state.contextSummary = {
        app: APP_CONFIG.APP_NAME,
        language: "id",
        source: "lanjutan diagnosis tersimpan",
        patient: detail.diagnosis.patient_profile || null,
        last_diagnosis: {
          result: detail.diagnosis.result,
          confidence: detail.diagnosis.confidence,
          top_result: top ? { name: top.disease_name, confidence: top.confidence, matched: (top.matched || []).map(function (m) { return m.name_local || m.name; }), missing: (top.missing || []).map(function (m) { return m.name_local || m.name; }) } : null,
          red_flags: expert.red_flags || [],
        },
      };
    } catch (err) {
      console.warn("[Aplikasi Kesehatan] konteks diagnosis:", err.message);
    }
    renderContextHint();
  }

  function renderContextHint() {
    if (!state.contextDiagnosis) {
      els.hint.textContent = DEFAULT_HINT;
      return;
    }
    var d = state.contextDiagnosis.diagnosis;
    els.hint.innerHTML =
      "Konteks aktif: diagnosis <strong>" + UI.escapeHtml(d.result || "–") + "</strong> (" + UI.percent(d.confidence || 0) + ") · " +
      UI.formatDate(d.created_at) + " · AI hanya membahas topik kesehatan dan tetap bersifat edukatif, bukan pengganti diagnosis medis.";
  }

  async function openConversation(id) {
    var conv = state.conversations.find(function (c) {
      return c.id === id;
    });
    if (!conv) {
      var list = await SB.listConversations().catch(function () { return []; });
      state.conversations = list;
      conv = list.find(function (c) {
        return c.id === id;
      });
    }
    if (!conv) {
      UI.toast("Percakapan tidak ditemukan.", "error");
      return;
    }

    state.activeConversation = conv;
    state.provider = conv.provider || "both";
    state.messages = [];
    state.renderedIds = {};
    state.pending = {};
    syncProviderPills();
    els.title.textContent = conv.title || "Percakapan";
    els.sub.textContent = "Provider: " + UI.providerLabel(conv.provider) + " · dimuat " + UI.timeAgo(conv.updated_at);
    els.body.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>Memuat pesan…</span></div>';
    renderConversationList();

    try {
      var messages = await SB.listMessages(id);
      state.messages = messages;
      messages.forEach(function (m) {
        state.renderedIds[m.id] = true;
      });
      renderChat();
    } catch (err) {
      els.body.innerHTML = UI.alert("danger", "Gagal memuat pesan", UI.escapeHtml(err.message));
    }

    await loadConversationContext(conv);
    subscribeRealtime(conv.id);

    var url = new URL(location.href);
    url.searchParams.set("conversation", conv.id);
    history.replaceState(null, "", url.toString());
  }

  function startNewChat() {
    state.activeConversation = null;
    state.messages = [];
    state.renderedIds = {};
    state.pending = {};
    state.contextDiagnosis = null;
    state.contextSummary = null;
    els.title.textContent = "Percakapan baru";
    els.sub.textContent = "Pilih provider lalu kirim pertanyaan pertama Anda";
    els.hint.textContent = DEFAULT_HINT;
    renderChat();
    renderConversationList();
    unsubscribeRealtime();
    var url = new URL(location.href);
    url.searchParams.delete("conversation");
    history.replaceState(null, "", url.toString());
    els.input.focus();
  }

  /* -------------------------------------------------------------- realtime */

  function unsubscribeRealtime() {
    if (state.channel) {
      SB.removeChannel(state.channel);
      state.channel = null;
    }
  }

  function subscribeRealtime(conversationId) {
    unsubscribeRealtime();
    state.channel = SB.subscribeMessages(conversationId, function (row) {
      if (state.renderedIds[row.id]) return;
      if (state.activeConversation && row.conversation_id !== state.activeConversation.id) return;
      state.renderedIds[row.id] = true;
      state.messages.push(row);
      state.messages.sort(function (a, b) {
        return String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id));
      });
      if (row.role === "assistant" && row.user_id !== window.__profileUserId && state.lastToastedId !== row.id) {
        state.lastToastedId = row.id;
        UI.toast("Pesan baru diterima dari perangkat lain.", "info", "Sinkronisasi realtime");
      }
      renderChat();
    });
  }

  /* ---------------------------------------------------------------- sending */

  function buildHistoryPayload() {
    var maxMessages = APP_CONFIG.AI.MAX_HISTORY_MESSAGES;
    var maxChars = APP_CONFIG.AI.MAX_MESSAGE_CHARS;
    return state.messages
      .filter(function (m) {
        return m.role === "user" || m.role === "assistant";
      })
      .slice(-maxMessages)
      .map(function (m) {
        return {
          role: m.role,
          provider: m.provider,
          content: String(m.content || "").slice(0, maxChars),
        };
      });
  }

  async function ensureConversation(firstText) {
    if (state.activeConversation) return state.activeConversation;
    var title = firstText.length > 56 ? firstText.slice(0, 56) + "…" : firstText;
    var diagnosisId = state.contextDiagnosis ? state.contextDiagnosis.diagnosis.id : null;
    var conv = await SB.createConversation(state.provider, title);
    if (diagnosisId) {
      conv = await SB.client
        .from("ai_conversations")
        .update({ diagnosis_id: diagnosisId })
        .eq("id", conv.id)
        .select()
        .single()
        .then(function (res) {
          if (res.error) throw new Error(res.error.message);
          return res.data;
        });
    }
    state.conversations.unshift(conv);
    state.activeConversation = conv;
    els.title.textContent = conv.title;
    renderConversationList();
    subscribeRealtime(conv.id);
    var url = new URL(location.href);
    url.searchParams.set("conversation", conv.id);
    history.replaceState(null, "", url.toString());
    return conv;
  }

  async function send() {
    var text = (els.input.value || "").trim();
    if (!text || state.sending) return;
    els.input.value = "";

    state.sending = true;
    UI.buttonLoading(els.sendBtn, true);

    try {
      var conv = await ensureConversation(text);
      var saved = await SB.addMessage({
        conversation_id: conv.id,
        provider: state.provider,
        role: "user",
        content: text,
      });
      state.renderedIds[saved.id] = true;
      state.messages.push(saved);
      renderChat();

      var providers = state.provider === "both" ? ["gemini", "deepseek"] : [state.provider];
      providers.forEach(function (p) {
        state.pending[p] = { status: "loading", error: null, question: text };
      });
      renderChat();

      await Promise.all(providers.map(function (p) { return requestProvider(p, text); }));

      SB.touchConversation(conv.id).catch(function () {});
      var fresh = await SB.listConversations().catch(function () { return null; });
      if (fresh) {
        state.conversations = fresh;
        renderConversationList();
      }
    } catch (err) {
      UI.toast(err.message, "error", "Gagal mengirim pesan");
    } finally {
      state.sending = false;
      UI.buttonLoading(els.sendBtn, false);
      els.input.focus();
    }
  }

  async function requestProvider(provider, question) {
    var payload = {
      context: state.contextSummary,
      messages: buildHistoryPayload(),
      question: question,
    };
    try {
      var res = await SB.aiChat(provider, payload);
      var content = (res && (res.content || res.text)) || "";
      var savedMsg = await SB.addMessage({
        conversation_id: state.activeConversation.id,
        provider: provider,
        role: "assistant",
        content: content,
        model: (res && res.model) || null,
      });
      state.renderedIds[savedMsg.id] = true;
      state.messages.push(savedMsg);
      delete state.pending[provider];
      renderChat();
      UI.toast(providerMeta(provider).name + " menjawab.", "success");
      return true;
    } catch (err) {
      state.pending[provider] = { status: "error", error: err.message, question: question };
      renderChat();
      UI.toast(providerMeta(provider).name + " sedang mengalami gangguan.", "warning", "Balasan gagal");
      return false;
    }
  }

  function retryProvider(provider) {
    var pending = state.pending[provider];
    var question = pending && pending.question;
    if (!question) return;
    state.pending[provider] = { status: "loading", error: null, question: question };
    renderChat();
    requestProvider(provider, question);
  }

  /* --------------------------------------------------------------- provider */

  function syncProviderPills() {
    els.providerPicker.querySelectorAll("[data-provider]").forEach(function (pill) {
      pill.classList.toggle("active", pill.getAttribute("data-provider") === state.provider);
    });
    delete state.pending.gemini;
    delete state.pending.deepseek;
  }

  async function setProvider(provider) {
    state.provider = provider;
    syncProviderPills();
    if (state.activeConversation) {
      state.activeConversation.provider = provider;
      try {
        await SB.updateConversationProvider(state.activeConversation.id, provider);
      } catch (err) {
        console.warn("[Aplikasi Kesehatan] provider:", err.message);
      }
      var idx = state.conversations.findIndex(function (c) {
        return c.id === state.activeConversation.id;
      });
      if (idx >= 0) state.conversations[idx].provider = provider;
      els.sub.textContent = "Provider: " + UI.providerLabel(provider);
      renderConversationList();
    }
  }

  /* ------------------------------------------------------------------- init */

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    window.__profileUserId = session.user.id;

    var profile = await Auth.getProfile();
    UI.mountShell({ page: "assistant", title: "AI Assistant", subtitle: "Chat dengan Gemini & DeepSeek" });
    UI.hydrateIcons(document);

    els.list = document.getElementById("conversation-list");
    els.body = document.getElementById("chat-body");
    els.input = document.getElementById("chat-input");
    els.sendBtn = document.getElementById("send-btn");
    els.title = document.getElementById("chat-title");
    els.sub = document.getElementById("chat-sub");
    els.hint = document.getElementById("chat-hint");
    els.providerPicker = document.getElementById("provider-picker");
    els.hint.textContent = DEFAULT_HINT;

    try {
      var prefs = await SB.getPreferences();
      if (prefs && prefs.default_provider) state.provider = prefs.default_provider;
    } catch (e) {}
    syncProviderPills();

    els.providerPicker.addEventListener("click", function (e) {
      var pill = e.target.closest("[data-provider]");
      if (pill) setProvider(pill.getAttribute("data-provider"));
    });

    document.getElementById("new-chat").addEventListener("click", function () {
      startNewChat();
    });

    els.sendBtn.addEventListener("click", send);
    els.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    });
    els.input.addEventListener("input", function () {
      els.input.style.height = "auto";
      els.input.style.height = Math.min(140, els.input.scrollHeight) + "px";
    });

    var params = new URLSearchParams(location.search);

    UI.loading.show("Memuat percakapan…");
    try {
      state.conversations = await SB.listConversations();
    } catch (err) {
      document.getElementById("page-alert").innerHTML = UI.alert("danger", "Gagal memuat percakapan", UI.escapeHtml(err.message));
      state.conversations = [];
    }
    UI.loading.hide();
    renderConversationList();

    var targetConversation = params.get("conversation");
    var targetDiagnosis = params.get("diagnosis");

    if (targetConversation) {
      await openConversation(targetConversation);
    } else {
      if (targetDiagnosis) {
        try {
          var detail = await SB.getDiagnosisDetail(targetDiagnosis);
          state.contextDiagnosis = detail;
          var expert = detail.diagnosis.expert_system_result || {};
          var top = expert.ranked && expert.ranked[0] ? expert.ranked[0] : null;
          state.contextSummary = {
            app: APP_CONFIG.APP_NAME,
            language: "id",
            source: "lanjutan diagnosis tersimpan",
            patient: detail.diagnosis.patient_profile || null,
            last_diagnosis: {
              result: detail.diagnosis.result,
              confidence: detail.diagnosis.confidence,
              top_result: top ? { name: top.disease_name, confidence: top.confidence, matched: (top.matched || []).map(function (m) { return m.name_local || m.name; }), missing: (top.missing || []).map(function (m) { return m.name_local || m.name; }) } : null,
              red_flags: expert.red_flags || [],
            },
          };
          els.title.textContent = "Diskusi: " + (detail.diagnosis.result || "diagnosis");
          els.sub.textContent = "Konteks diagnosis dimuat · provider " + UI.providerLabel(state.provider);
          renderContextHint();
        } catch (err) {
          UI.toast("Konteks diagnosis tidak dapat dimuat.", "warning");
        }
      }
      renderChat();
      els.input.focus();
    }
  }

  init();
})();
