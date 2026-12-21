/* ============================================================================
   Aplikasi Kesehatan — konfigurasi aplikasi (frontend)
   Hanya berisi publishable key Supabase. API key Gemini & DeepSeek TIDAK
   boleh berada di sini — keduanya disimpan sebagai Supabase Secrets dan
   diakses melalui Edge Functions.
   ============================================================================ */

(function () {
  "use strict";

  window.APP_CONFIG = {
    APP_NAME: "Aplikasi Kesehatan",
    APP_TAGLINE: "Sistem Pakar Diagnosis Penyakit",
    APP_DESCRIPTION:
      "Sistem pakar diagnosis penyakit berbasis gejala dengan mesin forward chaining, dilengkapi analisis Gemini AI dan DeepSeek AI.",

    SUPABASE_URL: "https://vlgdoouhnvwedmujcgcc.supabase.co",
    SUPABASE_KEY: "sb_publishable_YqMasVf-9WPEcr7Dg1xmAg_XBevCpIX",

    FUNCTIONS: {
      gemini: "gemini-chat",
      deepseek: "deepseek-chat",
    },

    AI: {
      MAX_HISTORY_MESSAGES: 12,
      MAX_MESSAGE_CHARS: 4000,
      MAX_CONTEXT_CHARS: 6000,
      ANALYSIS_MAX_TOKENS: 1600,
      CHAT_MAX_TOKENS: 1200,
      TIMEOUT_MS: 90000,
      SEND_DEBOUNCE_MS: 600,
    },

    ENGINE: {
      VERSION: "1.0.0",
      TOP_N: 5,
      MIN_COVERAGE: 0.08,
      MAX_RANKED: 3,
      EVIDENCE_REF: 2,
    },

    RED_FLAG_KEYWORDS: [
      "difficulty breathing",
      "sesak napas",
      "sulit bernapas",
      "nyeri dada",
      "chest pain",
      "perdarahan",
      "bleeding",
      "kejang",
      "seizure",
      "pingsan",
      "kehilangan kesadaran",
      "unconscious",
      "lemas berat",
      "batuk berdarah",
    ],

    EMERGENCY_MESSAGE:
      "Jika gejala terasa berat, memburuk dengan cepat, atau termasuk tanda kegawatdaruratan, segera cari bantuan medis profesional.",
    DISCLAIMER:
      "Hasil aplikasi ini merupakan informasi edukatif berdasarkan data dan rule yang digunakan. Hasil ini bukan diagnosis medis final dan tidak menggantikan pemeriksaan oleh tenaga kesehatan profesional.",

    PROVIDERS: {
      gemini: { label: "Gemini AI", short: "Gemini", color: "gemini" },
      deepseek: { label: "DeepSeek AI", short: "DeepSeek", color: "deepseek" },
      both: { label: "Gemini + DeepSeek", short: "Both", color: "primary" },
    },
  };
})();
