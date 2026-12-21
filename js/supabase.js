/* ============================================================================
   Aplikasi Kesehatan — supabase.js
   Inisialisasi Supabase client + lapisan akses data (knowledge base, riwayat
   diagnosis, percakapan AI, preferensi, admin, realtime, Edge Functions AI).
   ============================================================================ */

(function () {
  "use strict";

  var CFG = window.APP_CONFIG;

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error("[Aplikasi Kesehatan] supabase-js tidak termuat.");
    window.SB = null;
    return;
  }

  var client = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: "Aplikasi Kesehatan.auth",
    },
  });

  function friendlyError(error) {
    var msg = (error && (error.message || error.error_description || error.msg)) || "Terjadi kesalahan.";
    if (/Could not find the table|relation .* does not exist|PGRST205|42P01/i.test(msg) || (error && error.code === "PGRST205")) {
      return new Error(
        "Database belum diinisialisasi. Jalankan supabase/01_schema.sql lalu supabase/02_seed_dataset.sql di Supabase SQL Editor."
      );
    }
    if (/JWT|token is expired|invalid claim/i.test(msg)) {
      return new Error("Sesi Anda berakhir. Silakan masuk kembali.");
    }
    if (/Failed to fetch|NetworkError|Load failed|Network request failed/i.test(msg)) {
      return new Error("Tidak dapat terhubung ke server. Periksa koneksi internet Anda.");
    }
    if (/row-level security|violates row-level/i.test(msg)) {
      return new Error("Akses ditolak oleh kebijakan keamanan data (RLS).");
    }
    if (/duplicate key value/i.test(msg)) {
      return new Error("Data dengan nilai unik tersebut sudah ada.");
    }
    return new Error(msg);
  }

  async function q(builder) {
    var res = await builder;
    if (res.error) throw friendlyError(res.error);
    return res.data;
  }

  async function qWithCount(builder) {
    var res = await builder;
    if (res.error) throw friendlyError(res.error);
    return { data: res.data, count: res.count };
  }

  async function currentUser() {
    var res = await client.auth.getSession();
    return res.data.session ? res.data.session.user : null;
  }

  async function currentUserId() {
    var user = await currentUser();
    if (!user) throw new Error("Sesi Anda berakhir. Silakan masuk kembali.");
    return user.id;
  }

  /* ----------------------------------------------------------- knowledge base */

  var kbCache = null;

  async function loadKnowledgeBase(force) {
    if (kbCache && !force) return kbCache;
    var results = await Promise.all([
      q(client.from("symptoms").select("*").order("name_local", { ascending: true })),
      q(client.from("diseases").select("*").order("name", { ascending: true })),
      q(
        client
          .from("disease_symptoms")
          .select("id,disease_id,symptom_id,weight,diseases(name),symptoms(name,name_local,icon)")
      ),
      q(
        client
          .from("rules")
          .select(
            "id,disease_id,rule_name,priority,diseases(name),rule_conditions(symptom_id,operator,weight,symptoms(name,name_local))"
          )
      ),
    ]);
    kbCache = { symptoms: results[0], diseases: results[1], relations: results[2], rules: results[3] };
    return kbCache;
  }

  function clearKnowledgeCache() {
    kbCache = null;
  }

  /* ---------------------------------------------------------------- diagnosis */

  async function saveDiagnosis(payload) {
    var userId = await currentUserId();
    var row = {
      user_id: userId,
      result: payload.result || null,
      confidence: payload.confidence === undefined || payload.confidence === null ? null : Number(payload.confidence),
      expert_system_result: payload.expert_system_result || {},
      patient_profile: payload.patient_profile || {},
      gemini_analysis: payload.gemini_analysis || null,
      deepseek_analysis: payload.deepseek_analysis || null,
      notes: payload.notes || null,
    };
    var saved = await q(client.from("diagnosis_history").insert(row).select().single());

    if (payload.symptom_ids && payload.symptom_ids.length) {
      var links = payload.symptom_ids.map(function (sid) {
        return { diagnosis_id: saved.id, symptom_id: sid };
      });
      var res = await client.from("diagnosis_symptoms").insert(links);
      if (res.error) console.warn("[Aplikasi Kesehatan] gagal menyimpan relasi gejala:", res.error.message);
    }
    return saved;
  }

  async function listDiagnoses(options) {
    var opts = options || {};
    var size = opts.limit || 20;
    var from = opts.offset || 0;
    var builder = client
      .from("diagnosis_history")
      .select("id,result,confidence,created_at,patient_profile,gemini_analysis,deepseek_analysis,notes", {
        count: "exact",
      })
      .order("created_at", { ascending: false });
    if (opts.search) builder = builder.ilike("result", "%" + opts.search + "%");
    builder = builder.range(from, from + size - 1);
    return qWithCount(builder);
  }

  async function getDiagnosisDetail(id) {
    var diag = await q(
      client.from("diagnosis_history").select("*").eq("id", id).maybeSingle()
    );
    if (!diag) throw new Error("Riwayat diagnosis tidak ditemukan.");
    var symptoms = await q(
      client
        .from("diagnosis_symptoms")
        .select("id,symptom_id,symptoms(name,name_local,icon)")
        .eq("diagnosis_id", id)
    );
    return { diagnosis: diag, symptoms: symptoms };
  }

  async function updateDiagnosisAI(id, patch) {
    return q(
      client
        .from("diagnosis_history")
        .update({
          gemini_analysis: patch.gemini_analysis,
          deepseek_analysis: patch.deepseek_analysis,
        })
        .eq("id", id)
        .select()
        .single()
    );
  }

  async function updateDiagnosisNotes(id, notes) {
    return q(client.from("diagnosis_history").update({ notes: notes }).eq("id", id).select().single());
  }

  async function deleteDiagnosis(id) {
    await q(client.from("diagnosis_history").delete().eq("id", id));
  }

  async function countDiagnoses() {
    var res = await client
      .from("diagnosis_history")
      .select("id", { count: "exact", head: true });
    if (res.error) throw friendlyError(res.error);
    return res.count || 0;
  }

  async function listOwnDiagnosisSymptomIds(limit) {
    var userId = await currentUserId();
    var diags = await q(
      client
        .from("diagnosis_history")
        .select("id")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit || 30)
    );
    if (!diags.length) return [];
    var ids = diags.map(function (d) {
      return d.id;
    });
    return q(
      client
        .from("diagnosis_symptoms")
        .select("symptom_id,symptoms(name,name_local,icon)")
        .in("diagnosis_id", ids)
    );
  }

  /* ------------------------------------------------------------- percakapan AI */

  async function listConversations() {
    var userId = await currentUserId();
    return q(
      client
        .from("ai_conversations")
        .select("id,title,provider,diagnosis_id,created_at,updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
    );
  }

  async function createConversation(provider, title) {
    var userId = await currentUserId();
    return q(
      client
        .from("ai_conversations")
        .insert({
          user_id: userId,
          provider: provider || "both",
          title: title || "Percakapan baru",
        })
        .select()
        .single()
    );
  }

  async function renameConversation(id, title) {
    return q(client.from("ai_conversations").update({ title: title }).eq("id", id).select().single());
  }

  async function updateConversationProvider(id, provider) {
    return q(client.from("ai_conversations").update({ provider: provider }).eq("id", id).select().single());
  }

  async function touchConversation(id) {
    var res = await client.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);
    if (res.error) console.warn("[Aplikasi Kesehatan] touch conversation:", res.error.message);
  }

  async function deleteConversation(id) {
    await q(client.from("ai_conversations").delete().eq("id", id));
  }

  async function listMessages(conversationId) {
    return q(
      client
        .from("ai_messages")
        .select("id,conversation_id,provider,role,content,model,created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
    );
  }

  async function addMessage(message) {
    var userId = await currentUserId();
    return q(
      client
        .from("ai_messages")
        .insert({
          conversation_id: message.conversation_id,
          user_id: userId,
          provider: message.provider,
          role: message.role,
          content: message.content,
          model: message.model || null,
        })
        .select()
        .single()
    );
  }

  async function countConversations() {
    var res = await client.from("ai_conversations").select("id", { count: "exact", head: true });
    if (res.error) throw friendlyError(res.error);
    return res.count || 0;
  }

  /* ---------------------------------------------------------------- preferensi */

  async function getPreferences() {
    var userId = await currentUserId();
    var pref = await q(client.from("user_preferences").select("*").eq("user_id", userId).maybeSingle());
    if (pref) return pref;
    return q(
      client
        .from("user_preferences")
        .insert({ user_id: userId })
        .select()
        .single()
    );
  }

  async function savePreferences(patch) {
    var userId = await currentUserId();
    return q(
      client
        .from("user_preferences")
        .upsert({ user_id: userId, ...patch }, { onConflict: "user_id" })
        .select()
        .single()
    );
  }

  /* -------------------------------------------------------------------- profil */

  async function getProfileRow() {
    var userId = await currentUserId();
    return q(client.from("profiles").select("*").eq("id", userId).maybeSingle());
  }

  async function updateProfileRow(patch) {
    var userId = await currentUserId();
    return q(client.from("profiles").update(patch).eq("id", userId).select().single());
  }

  /* --------------------------------------------------------------------- admin */

  async function adminCount(table) {
    var res = await client.from(table).select("id", { count: "exact", head: true });
    if (res.error) throw friendlyError(res.error);
    return res.count || 0;
  }

  async function adminStats() {
    var tables = [
      "diseases",
      "symptoms",
      "disease_symptoms",
      "rules",
      "profiles",
      "diagnosis_history",
      "ai_conversations",
      "ai_usage_logs",
    ];
    var values = await Promise.all(
      tables.map(function (t) {
        return adminCount(t);
      })
    );
    var stats = {};
    tables.forEach(function (t, i) {
      stats[t] = values[i];
    });
    return stats;
  }

  function selectTable(table, columns, options) {
    var opts = options || {};
    var builder = client.from(table).select(columns || "*", { count: opts.count ? "exact" : undefined });
    if (opts.order) builder = builder.order(opts.order, { ascending: opts.ascending !== false });
    if (opts.limit) builder = builder.limit(opts.limit);
    if (opts.eq) {
      Object.keys(opts.eq).forEach(function (key) {
        builder = builder.eq(key, opts.eq[key]);
      });
    }
    if (opts.ilike) {
      Object.keys(opts.ilike).forEach(function (key) {
        builder = builder.ilike(key, opts.ilike[key]);
      });
    }
    return opts.count ? qWithCount(builder) : q(builder);
  }

  function insertTable(table, row) {
    return q(client.from(table).insert(row).select().single());
  }

  function updateTable(table, id, patch) {
    return q(client.from(table).update(patch).eq("id", id).select().single());
  }

  function deleteTable(table, id) {
    return q(client.from(table).delete().eq("id", id));
  }

  async function listUsageLogs(options) {
    var opts = options || {};
    var builder = client
      .from("ai_usage_logs")
      .select("id,user_id,provider,mode,success,http_status,error,model,prompt_tokens,completion_tokens,total_tokens,latency_ms,created_at", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .limit(opts.limit || 50);
    if (opts.provider) builder = builder.eq("provider", opts.provider);
    if (opts.onlyErrors) builder = builder.eq("success", false);
    return qWithCount(builder);
  }

  async function listDatasetImports() {
    return q(
      client
        .from("dataset_imports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20)
    );
  }

  async function logDatasetImport(row) {
    return insertTable("dataset_imports", row);
  }

  /* ------------------------------------------------------------- realtime sync */

  function subscribeMessages(conversationId, onInsert) {
    return client
      .channel("messages-" + conversationId)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "ai_messages", filter: "conversation_id=eq." + conversationId },
        function (payload) {
          if (payload.new) onInsert(payload.new);
        }
      )
      .subscribe();
  }

  function subscribeOwnDiagnoses(userId, onChange) {
    return client
      .channel("diagnoses-" + userId)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "diagnosis_history", filter: "user_id=eq." + userId },
        function (payload) {
          onChange(payload);
        }
      )
      .subscribe();
  }

  function removeChannel(channel) {
    if (channel) client.removeChannel(channel);
  }

  /* ------------------------------------------------------------- Edge Functions */

  function invoke(provider, payload) {
    var name = CFG.FUNCTIONS[provider];
    if (!name) return Promise.reject(new Error("Provider AI tidak dikenal."));
    return client.functions.invoke(name, { body: payload }).then(function (res) {
      if (res.error) {
        var context = res.error.context;
        if (context && typeof context.json === "function") {
          return context
            .json()
            .catch(function () {
              return null;
            })
            .then(function (body) {
              throw new Error((body && (body.error || body.message)) || "Layanan " + provider + " tidak dapat dihubungi.");
            });
        }
        throw new Error(res.error.message || "Layanan " + provider + " tidak dapat dihubungi.");
      }
      if (res.data && res.data.error) throw new Error(res.data.error);
      return res.data;
    });
  }

  async function aiAnalyze(provider, payload) {
    return invoke(provider, Object.assign({ mode: "analysis" }, payload));
  }

  async function aiChat(provider, payload) {
    return invoke(provider, Object.assign({ mode: "chat" }, payload));
  }

  window.SB = {
    client: client,
    friendlyError: friendlyError,
    currentUser: currentUser,
    currentUserId: currentUserId,
    loadKnowledgeBase: loadKnowledgeBase,
    clearKnowledgeCache: clearKnowledgeCache,
    saveDiagnosis: saveDiagnosis,
    listDiagnoses: listDiagnoses,
    getDiagnosisDetail: getDiagnosisDetail,
    updateDiagnosisAI: updateDiagnosisAI,
    updateDiagnosisNotes: updateDiagnosisNotes,
    deleteDiagnosis: deleteDiagnosis,
    countDiagnoses: countDiagnoses,
    listOwnDiagnosisSymptomIds: listOwnDiagnosisSymptomIds,
    listConversations: listConversations,
    createConversation: createConversation,
    renameConversation: renameConversation,
    updateConversationProvider: updateConversationProvider,
    touchConversation: touchConversation,
    deleteConversation: deleteConversation,
    listMessages: listMessages,
    addMessage: addMessage,
    countConversations: countConversations,
    getPreferences: getPreferences,
    savePreferences: savePreferences,
    getProfileRow: getProfileRow,
    updateProfileRow: updateProfileRow,
    adminCount: adminCount,
    adminStats: adminStats,
    selectTable: selectTable,
    insertTable: insertTable,
    updateTable: updateTable,
    deleteTable: deleteTable,
    listUsageLogs: listUsageLogs,
    listDatasetImports: listDatasetImports,
    logDatasetImport: logDatasetImport,
    subscribeMessages: subscribeMessages,
    subscribeOwnDiagnoses: subscribeOwnDiagnoses,
    removeChannel: removeChannel,
    aiAnalyze: aiAnalyze,
    aiChat: aiChat,
  };
})();
