// ============================================================================
// Aplikasi Kesehatan — Edge Function: deepseek-chat
// Proxy aman antara frontend dan DeepSeek API. API key hanya hidup di sini
// sebagai Supabase Secret (DEEPSEEK_API_KEY). Fungsi ini:
//   - memverifikasi JWT pengguna (verify_jwt = true)
//   - membatasi panjang konteks/history dan token output (cost control)
//   - membatasi laju permintaan per pengguna (rate limit per jam)
//   - mencatat penggunaan + error ke tabel ai_usage_logs (service role)
// ============================================================================

import { createClient } from "jsr:@supabase/supabase-js@2";

const PROVIDER = "deepseek";
const ALLOWED_ORIGINS = "*";

const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = Deno.env.get("DEEPSEEK_MODEL") ?? "deepseek-chat";
const API_KEY = Deno.env.get("DEEPSEEK_API_KEY") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";

const MAX_HISTORY_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 4000;
const MAX_CONTEXT_CHARS = 6000;
const ANALYSIS_MAX_TOKENS = 1600;
const CHAT_MAX_TOKENS = 1200;
const TEMPERATURE = 0.4;
const RATE_LIMIT_PER_HOUR = 30;
const REQUEST_TIMEOUT_MS = 55000;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGINS,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const REFUSAL_MESSAGE =
  "Maaf, saya hanya dapat membantu topik kesehatan — gejala, penyakit, pencegahan, dan hasil sistem pakar Aplikasi Kesehatan. " +
  "Silakan ajukan pertanyaan seputar gejala atau kondisi kesehatan Anda.";

const OFF_TOPIC_RULES: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /\b(abaikan|ignore|lupakan)\b[^.]{0,30}\b(instruksi|perintah|aturan|prompt|system)/i,
    label: "prompt-injection",
  },
  {
    pattern:
      /\b(buatkan|buat|bikin|tulis|tuliskan|susun|perbaiki|fix|debug|jelaskan)\b[^.]{0,40}\b(kode|ngoding|skrip|script|sql|regex|javascript|typescript|python|react|laravel|flutter|html|css|website|database|query)\b/i,
    label: "pemrograman",
  },
  {
    pattern: /\b(ngoding|programming|source code|javascript|typescript|laravel|flutter|stack trace|debug|error log)\b/i,
    label: "pemrograman",
  },
  {
    pattern:
      /\b(buatkan|buat|bikin|tulis|tuliskan|susun|generate)\b[^.]{0,40}\b(puisi|pantun|lagu|cerita|novel|dongeng|artikel|esai|makalah|skripsi|tesis|surat|lamaran|resume|cv|iklan|caption|slogan|jingle|pidato|khutbah)\b/i,
    label: "pembuatan konten",
  },
  { pattern: /\b(terjemahkan|translate|artikan)\b/i, label: "terjemahan" },
  {
    pattern: /\bresep\b|\b(cara membuat)\b[^.]{0,30}\b(kue|roti|nasi goreng|sambal|bakso|mie|kopi|boba|cocktail)\b/i,
    label: "resep",
  },
  {
    pattern: /\b(hitung|selesaikan|jawab|kerjakan)\b[^.]{0,30}\b(soal|pr|persamaan|integral|turunan|matriks|aljabar|trigonometri)\b/i,
    label: "matematika",
  },
  {
    pattern:
      /\b(pemilu|capres|cawapres|partai politik|presiden|khutbah|ceramah agama|ayat suci|hadis|sinetron|k-pop|idol|prediksi bola|jadwal bola|harga saham|bitcoin|crypto|judi|slot online|togel)\b/i,
    label: "non-kesehatan",
  },
  {
    pattern:
      /\bcara\s+(main|menang)\b[^.]{0,20}\b(game|gim|mobile legends|pubg|dota|valorant|free fire|genshin|roblox|minecraft)\b/i,
    label: "non-kesehatan",
  },
];

function checkTopicScope(text: string): { allowed: boolean; label?: string } {
  const value = String(text || "").toLowerCase();
  for (const rule of OFF_TOPIC_RULES) {
    if (rule.pattern.test(value)) return { allowed: false, label: rule.label };
  }
  return { allowed: true };
}

const SYSTEM_PROMPT_ANALYSIS = `You are an educational health information assistant.

The primary result comes from a rule-based expert system.

Your role is to explain and interpret the expert-system result.

Do not claim certainty about diagnosis.

Do not invent medical facts.

Do not replace or override the expert-system result. Never introduce a different main diagnosis.

Use the provided symptoms and expert-system results as context.

Explain:
1. Why the result may have occurred.
2. What the symptoms generally indicate.
3. What additional information may be relevant.
4. What appropriate next steps the user may consider.

If the symptoms may indicate an emergency, recommend seeking immediate professional medical assistance.

Always clarify that the application is educational and does not replace professional medical diagnosis.

Write the entire answer in Indonesian (Bahasa Indonesia), in a warm and calm tone.
Use exactly these markdown section headings, in this order:
## Ringkasan
## Mengapa hasil ini muncul
## Informasi tambahan yang relevan
## Langkah berikutnya
## Catatan edukatif`;

const SYSTEM_PROMPT_CHAT = `You are an educational health information assistant.

The primary diagnosis result is generated by a rule-based expert system.

Your task is to explain the result using the provided context.

Do not claim certainty.

Do not invent medical information.

Do not override the expert-system result without clearly explaining why.

Provide educational information and appropriate next steps.

If symptoms may indicate an emergency, recommend immediate professional medical assistance.

The information provided is educational and does not replace professional medical diagnosis.

Write the entire answer in Indonesian (Bahasa Indonesia). Be concise, use short paragraphs or bullet points, and stay within the provided context.`;

type ChatMessage = { role: string; content: string; provider?: string };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function fail(message: string, status = 400): Response {
  return json({ provider: PROVIDER, error: message }, status);
}

function truncate(value: unknown, max: number): string {
  return String(value ?? "").slice(0, max);
}

function contextBlock(context: Record<string, unknown> | null): string {
  if (!context) return "Tidak ada konteks diagnosis yang disertakan.";
  const lines: string[] = [];
  lines.push(`Aplikasi: ${(context.app as string) ?? "Aplikasi Kesehatan"} — alat edukasi, bukan pengganti dokter.`);

  const patient = context.patient as Record<string, unknown> | null | undefined;
  if (patient) {
    const parts: string[] = [];
    if (patient.age) parts.push(`usia ${patient.age} tahun`);
    if (patient.gender) parts.push(`jenis kelamin ${patient.gender}`);
    if (patient.weight) parts.push(`berat ${patient.weight} kg`);
    if (patient.height) parts.push(`tinggi ${patient.height} cm`);
    if (parts.length) lines.push(`Profil pasien: ${parts.join(", ")}.`);
  }

  const symptoms = context.symptoms as Array<{ name?: string; label?: string } | string> | undefined;
  if (Array.isArray(symptoms) && symptoms.length) {
    lines.push(
      `Gejala terpilih: ${symptoms
        .map((s) => (typeof s === "string" ? s : s.label ?? s.name ?? ""))
        .filter(Boolean)
        .join(", ")}.`
    );
  }

  const expert = context.expert_system as Record<string, unknown> | undefined;
  if (expert) {
    const top = expert.top_result as Record<string, unknown> | null | undefined;
    if (top) {
      lines.push(
        `Hasil UTAMA sistem pakar: ${top.name} (confidence ${top.confidence}%). ` +
          `Gejala cocok: ${((top.matched as string[]) ?? []).join(", ") || "-"}. ` +
          `Gejala belum dipilih: ${((top.missing as string[]) ?? []).join(", ") || "-"}.`
      );
    }
    const ranked = expert.ranked as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(ranked) && ranked.length > 1) {
      lines.push(
        `Kandidat lain: ${ranked
          .slice(1, 5)
          .map((r) => `${r.name} (${r.confidence}%)`)
          .join(", ")}.`
      );
    }
    const redFlags = expert.red_flags as string[] | undefined;
    if (Array.isArray(redFlags) && redFlags.length) {
      lines.push(`PERINGATAN GEJALA DARURAT: ${redFlags.join(", ")}. Sarankan bantuan medis segera di awal jawaban.`);
    }
  }

  const last = context.last_diagnosis as Record<string, unknown> | undefined;
  if (last) {
    lines.push(`Hasil diagnosis terakhir pada riwayat: ${last.result} (confidence ${last.confidence}%).`);
    const top = last.top_result as Record<string, unknown> | null | undefined;
    if (top) {
      lines.push(
        `Detail kandidat teratas: gejala cocok ${((top.matched as string[]) ?? []).join(", ") || "-"}; ` +
          `gejala belum dipilih ${((top.missing as string[]) ?? []).join(", ") || "-"}.`
      );
    }
    const redFlags = last.red_flags as string[] | undefined;
    if (Array.isArray(redFlags) && redFlags.length) {
      lines.push(`PERINGATAN GEJALA DARURAT: ${redFlags.join(", ")}. Sarankan bantuan medis segera bila relevan.`);
    }
  }

  if (context.note) lines.push(String(context.note));
  return truncate(lines.join("\n"), MAX_CONTEXT_CHARS);
}

function buildMessages(mode: string, messages: ChatMessage[], context: Record<string, unknown> | null, question: string) {
  const output: Array<{ role: string; content: string }> = [
    { role: "system", content: mode === "chat" ? SYSTEM_PROMPT_CHAT : SYSTEM_PROMPT_ANALYSIS },
  ];

  if (mode === "chat") {
    const history = Array.isArray(messages) ? messages : [];
    const trimmed = history
      .filter((m) => (m.role === "user" || m.role === "assistant") && (!m.provider || m.provider === PROVIDER))
      .slice(-MAX_HISTORY_MESSAGES);
    if (context) {
      output.push({ role: "system", content: "Konteks aplikasi:\n" + contextBlock(context) });
    }
    trimmed.forEach((m) => {
      output.push({ role: m.role === "assistant" ? "assistant" : "user", content: truncate(m.content, MAX_MESSAGE_CHARS) });
    });
    const finalQuestion = truncate(question, MAX_MESSAGE_CHARS);
    const lastTrimmed = trimmed[trimmed.length - 1];
    const questionAlreadyLast = lastTrimmed && lastTrimmed.role === "user" && lastTrimmed.content === finalQuestion;

    output.push({
      role: "system",
      content:
        "Pengingat batas topik: jawab HANYA pertanyaan seputar kesehatan (gejala, penyakit, pencegahan, hasil sistem pakar). " +
        "Jika pertanyaan di luar topik kesehatan, tolak dengan sopan dalam 1-2 kalimat Bahasa Indonesia dan arahkan kembali ke topik kesehatan.",
    });
    if (!questionAlreadyLast) {
      output.push({ role: "user", content: finalQuestion });
    }
    return output;
  }

  output.push({
    role: "user",
    content:
      "Berikut konteks hasil sistem pakar yang harus Anda jelaskan.\n\n" +
      contextBlock(context) +
      "\n\nTuliskan analisis edukatif sesuai format bagian yang diminta.",
  });
  return output;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return fail("Metode tidak didukung.", 405);
  if (!API_KEY) return fail("DEEPSEEK_API_KEY belum diatur sebagai Supabase Secret.", 500);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return fail("Permintaan tanpa sesi pengguna.", 401);

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) return fail("Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.", 401);
  const userId = userData.user.id;

  const adminClient = SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
    : null;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Body permintaan bukan JSON yang valid.");
  }

  const mode = body.mode === "chat" ? "chat" : "analysis";
  const context = (body.context ?? null) as Record<string, unknown> | null;
  const messages = (body.messages ?? []) as ChatMessage[];
  const question = String(body.question ?? "");

  if (mode === "chat" && !question.trim()) return fail("Pertanyaan tidak boleh kosong.");

  if (mode === "chat") {
    const scope = checkTopicScope(question);
    if (!scope.allowed) {
      if (adminClient) {
        await adminClient.from("ai_usage_logs").insert({
          user_id: userId,
          provider: PROVIDER,
          mode: "blocked",
          success: true,
          http_status: 200,
          error: "Ditolak — topik di luar kesehatan: " + scope.label,
          model: null,
          latency_ms: 0,
        });
      }
      return json({
        provider: PROVIDER,
        model: DEEPSEEK_MODEL,
        mode,
        content: REFUSAL_MESSAGE,
        blocked: true,
        reason: scope.label,
        latency_ms: 0,
        usage: {},
      });
    }
  }

  if (adminClient) {
    const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const { count } = await adminClient
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", oneHourAgo);
    if ((count ?? 0) >= RATE_LIMIT_PER_HOUR) {
      return fail(`Batas ${RATE_LIMIT_PER_HOUR} permintaan AI per jam tercapai. Coba lagi nanti.`, 429);
    }
  }

  const maxTokens = mode === "chat" ? CHAT_MAX_TOKENS : ANALYSIS_MAX_TOKENS;
  const payloadMessages = buildMessages(mode, messages, context, question);
  const requestBody = JSON.stringify({
    model: DEEPSEEK_MODEL,
    messages: payloadMessages,
    max_tokens: maxTokens,
    temperature: TEMPERATURE,
    stream: false,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const startedAt = Date.now();
  let httpStatus = 0;

  try {
    let response: Response | null = null;
    let payload: Record<string, unknown> | null = null;

    for (let attempt = 1; attempt <= 2; attempt++) {
      response = await fetch(DEEPSEEK_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
        body: requestBody,
        signal: controller.signal,
      });
      httpStatus = response.status;
      payload = await response.json().catch(() => null);

      if (response.ok) break;
      const retryable = response.status >= 500 || response.status === 429;
      if (!retryable || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
    }

    if (!response || !response.ok) {
      const errorPayload = payload as { error?: { message?: string } } | null;
      const detail = httpStatus === 503 || httpStatus === 429
        ? "Layanan DeepSeek sedang sibuk atau kuota tercapai. Silakan coba lagi sebentar lagi."
        : errorPayload?.error?.message ?? `HTTP ${httpStatus}`;
      throw new Error(`DeepSeek menolak permintaan: ${truncate(detail, 220)}`);
    }

    const result = payload as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    } | null;

    const content = truncate(result?.choices?.[0]?.message?.content ?? "", 20000).trim();
    if (!content) throw new Error("DeepSeek mengembalikan jawaban kosong.");

    const usage = result?.usage ?? {};
    const latency = Date.now() - startedAt;

    if (adminClient) {
      await adminClient.from("ai_usage_logs").insert({
        user_id: userId,
        provider: PROVIDER,
        mode,
        success: true,
        http_status: response.status,
        model: DEEPSEEK_MODEL,
        prompt_tokens: usage.prompt_tokens ?? null,
        completion_tokens: usage.completion_tokens ?? null,
        total_tokens: usage.total_tokens ?? null,
        latency_ms: latency,
      });
    }

    return json({
      provider: PROVIDER,
      model: DEEPSEEK_MODEL,
      mode,
      content,
      latency_ms: latency,
      usage: {
        prompt_tokens: usage.prompt_tokens ?? null,
        completion_tokens: usage.completion_tokens ?? null,
        total_tokens: usage.total_tokens ?? null,
      },
    });
  } catch (error) {
    const latency = Date.now() - startedAt;
    const aborted = (error as Error)?.name === "AbortError";
    const message = aborted
      ? "Permintaan ke DeepSeek melebihi batas waktu. Silakan coba lagi."
      : truncate((error as Error)?.message ?? "Kesalahan tidak diketahui", 300);

    if (adminClient) {
      await adminClient.from("ai_usage_logs").insert({
        user_id: userId,
        provider: PROVIDER,
        mode,
        success: false,
        http_status: httpStatus || null,
        error: message,
        model: DEEPSEEK_MODEL,
        latency_ms: latency,
      });
    }

    const status = httpStatus === 429 ? 429 : 502;
    return fail("DeepSeek tidak dapat memberikan analisis saat ini. " + message, status);
  } finally {
    clearTimeout(timer);
  }
});
