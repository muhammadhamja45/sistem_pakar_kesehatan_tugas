# Aplikasi Kesehatan — Sistem Pakar Diagnosis Penyakit

Aplikasi web **Sistem Pakar Diagnosis Penyakit Berdasarkan Gejala** dengan tiga sumber analisis:

| Engine | Peran |
| --- | --- |
| **Sistem Pakar** (rule-based + forward chaining) | Hasil utama diagnosis |
| **Gemini AI** | Interpretasi, edukasi, langkah lanjutan |
| **DeepSeek AI** | Analisis alternatif & penjelasan tambahan |

Dibangun **tanpa framework frontend** — HTML5, CSS3, dan Vanilla JavaScript murni — dengan **Supabase** sebagai database, autentikasi, realtime, dan Edge Functions sebagai proxy API AI yang aman.

> **Catatan medis:** Aplikasi ini bersifat **edukatif / decision support**. Hasilnya bukan diagnosis medis final dan tidak menggantikan pemeriksaan tenaga kesehatan profesional.

> 🔐 Kredensial akun admin disimpan di **`AKUN-LOKAL.md`** (di-gitignore, tidak ikut ter-upload). Jangan menaruh password di README karena README umumnya ikut dipublikasikan.

---

## 1. Project Overview

```
REGISTER -> LOGIN -> DASHBOARD -> PILIH GEJALA -> SISTEM PAKAR -> HASIL
   -> GEMINI AI -> DEEPSEEK AI -> COMPARE -> CHAT -> SAVE HISTORY
   -> SYNC MULTI DEVICE (Supabase Realtime)
```

Fitur utama:

- Wizard diagnosis 3 langkah (profil pasien, pilih gejala, hasil + analisis AI)
- Mesin inferensi transparan: setiap hasil menampilkan rule yang terpenuhi, bobot, dan alasan skor
- Analisis Gemini dan DeepSeek **berdampingan** dengan loading & error terpisah
- Perbandingan otomatis (similarities & differences) antar kedua analisis
- AI chat assistant (Gemini / DeepSeek / Both) dengan riwayat tersimpan & sinkronisasi realtime
- Riwayat diagnosis lengkap: hasil pakar, analisis AI, catatan pribadi, hapus, cari
- Multi-user dengan isolasi data penuh melalui **Row Level Security**
- Admin panel: statistik, CRUD penyakit/gejala, editor relasi & bobot, log penggunaan AI, import dataset
- PWA: installable, offline shell, cache aset statis
- Light & dark mode

### Struktur file

```
/
├── index.html                  # Landing page
├── cara-kerja.html             # Dokumentasi: flowchart 5 fase (responsif), pagar topik AI, detail teknis
├── login.html / register.html  # Autentikasi
├── forgot-password.html / reset-password.html
├── dashboard.html              # Ringkasan aktivitas
├── diagnosis.html              # Wizard sistem pakar + AI analysis
├── symptoms.html               # Jelajah gejala
├── diseases.html               # Jelajah penyakit
├── assistant.html              # AI chat assistant
├── history.html                # Riwayat diagnosis
├── profile.html / settings.html
├── admin.html                  # Admin panel (role admin)
├── css/  (style, components, responsive)
├── js/
│   ├── vendor/supabase.js      # supabase-js v2 (UMD, lokal)
│   ├── config.js               # URL + publishable key Supabase
│   ├── supabase.js             # client + lapisan akses data
│   ├── auth.js  ui.js  expert-system.js
│   ├── dashboard.js  diagnosis.js  symptoms.js  diseases.js
│   ├── ai-assistant.js  history.js  profile.js  settings.js  admin.js
├── pwa/  (manifest.json, service-worker.js, offline.html, icons/)
├── supabase/
│   ├── 01_schema.sql           # skema + RLS + realtime
│   ├── 02_seed_dataset.sql     # knowledge base dari dataset
│   ├── config.toml
│   └── functions/
│       ├── gemini-chat/index.ts
│       └── deepseek-chat/index.ts
├── dataset/                    # CSV Kaggle + hasil olahan (clean.json, content.json)
├── tools/                      # dev tools (gen_seed, gen_icons, test, serve)
└── _headers                    # header hosting (Service-Worker-Allowed, dsb.)
```

---

## 2. Dataset

Sumber: **Disease Symptoms and Patient Profile Dataset** (Kaggle, `uom190346a`).

Kolom: `Disease, Fever, Cough, Fatigue, Difficulty Breathing, Age, Gender, Blood Pressure, Cholesterol Level, Outcome Variable`.

Dataset asli hanya memuat 4 gejala, sehingga basis pengetahuan diperluas dengan **katalog gejala terkurasi (87 gejala, 14 kategori)** dan **pemetaan gejala per penyakit** yang dihasilkan lalu di-QC menggunakan DeepSeek.

Pipeline pengolahan (sudah dijalankan, hasil tersimpan):

```
CSV Kaggle -> tools/prepare.js -> dataset/clean.json
    (349 baris; 114 penyakit; bobot empiris P(gejala|penyakit) dengan Laplace smoothing)

dataset/symptoms.json
    (katalog 87 gejala terkurasi: nama Inggris + Indonesia, kategori, ikon, deskripsi)

tools/gen_symptom_map.js  (DeepSeek) -> dataset/symptom_map.json
    (4-7 gejala khas per penyakit, tingkat: utama / sering / kadang)

tools/review_symptom_map.js (DeepSeek QC)
    (membuang gejala yang tidak lazim untuk penyakit tsb + memastikan minimal 3 gejala khas)

tools/gen_seed.js (memakai tools/kb_source.js) -> supabase/02_seed_dataset.sql
    (gabungan: 4 gejala asli memakai bobot empiris dataset; gejala lain memakai bobot tingkat
     utama = 0,85 | sering = 0,65 | kadang = 0,45)
```

Statistik basis pengetahuan yang di-seed: **114 penyakit · 87 gejala · 841 relasi · 114 rule** (rata-rata ± 7,3 kondisi per penyakit).

Mesin pakar bersifat generik — menambah/mengubah gejala cukup lewat Admin Panel, atau perbarui `dataset/symptoms.json` + `dataset/symptom_map.json` lalu jalankan ulang `tools/gen_seed.js`.

---

## 3. Sistem Pakar

Pendekatan: **Rule-Based Expert System + Forward Chaining + Weighted Certainty + penyesuaian profil pasien**. Implementasi murni JavaScript di `js/expert-system.js` (data selalu berasal dari Supabase, tidak ada hasil hardcode).

Fakta awal = gejala yang dipilih pengguna. Mesin mencocokkan fakta dengan kondisi setiap rule dan menghitung:

```
coverage          = Σ bobot gejala cocok / Σ bobot semua kondisi rule      (kecocokan rule)
evidence_factor   = 0.45 + 0.55 × min(1, Σ bobot cocok / 2)                (kekuatan bukti)
prior_factor      = faktor usia (gaussian terhadap mean/std dataset) × faktor jenis kelamin
                    (faktor penalti-saja ≤ 1: profil yang kurang khas menurunkan skor)

confidence = coverage × evidence_factor × prior_factor × 100
```

`evidence_factor` mencegah penyakit dengan satu kondisi selalu menang 100% — semakin banyak gejala kuat yang cocok, semakin tinggi dukungannya.

Output tiap kandidat memuat: `confidence`, `matched` (gejala cocok + bobot), `missing` (gejala belum dipilih + bobot), rule yang terpenuhi, dan `trace` penjelasan langkah demi langkah ("Mengapa hasil ini muncul?").

Diuji dengan `node tools/test-expert-system.js` — **18/18 skenario lulus** (ranking, determinisme, red flag, pengaruh profil, batas nilai).

### Deteksi kegawatdaruratan

Gejala yang mengandung kata kunci darurat (`sesak napas`, `nyeri dada`, `perdarahan`, `kejang`, dll. — lihat `RED_FLAG_KEYWORDS` di `js/config.js`) memicu peringatan merah di halaman hasil dan instruksi mencari bantuan medis segera.

---

## 4. Forward Chaining

```
User memilih gejala
        ↓
Ambil fakta (facts = selected symptom ids)
        ↓
Untuk setiap rule: evaluasi kondisi (symptom_id, weight, operator)
        ↓
Kondisi terpenuhi = fakta baru → hitung coverage & bukti
        ↓
Sesuaikan dengan profil pasien (usia, jenis kelamin, BP, kolesterol)
        ↓
Ranking penyakit (score DESC, coverage, prioritas rule)
        ↓
Hasil diagnosis + trace rule (transparan)
```

Contoh tampilan trace:

```
Rule RULE-012 — 3 dari 4 kondisi terpenuhi (bobot 2.40 dari 3.30).
Gejala cocok: Demam (0.80), Batuk (0.80), Kelelahan (0.80)
Belum dipilih: Sesak Napas (0.90)
Faktor kekuatan bukti: 0.945 (total bobot gejala cocok 2.40).
Faktor profil pasien: 0.982 (usia, jenis kelamin, dan profil dataset bila tersedia).
Skor akhir = kecocokan rule 72.7% × bukti 94.5% × profil 98.2% = 67.5%.
```

---

## 5. Database

Tabel di `supabase/01_schema.sql`:

| Tabel | Isi |
| --- | --- |
| `profiles` | Profil pengguna (terhubung `auth.users`, kolom `role`) |
| `user_preferences` | Tema & provider AI default |
| `diseases` | Knowledge base penyakit + `profile_stats` JSONB dari dataset |
| `symptoms` | Knowledge base gejala (nama dataset + nama Indonesia + ikon) |
| `disease_symptoms` | Relasi penyakit-gejala + `weight` (bobot empiris dataset atau bobot tingkat katalog) |
| `rules` | Satu rule forward-chaining per penyakit (nama + prioritas) |
| `rule_conditions` | Kondisi rule (gejala, operator, bobot) |
| `diagnosis_history` | Riwayat diagnosis + hasil pakar (JSONB) + analisis AI + catatan |
| `diagnosis_symptoms` | Relasi diagnosis-gejala yang dipilih |
| `ai_conversations` | Percakapan AI (judul, provider, tautan diagnosis) |
| `ai_messages` | Pesan percakapan (role, provider, konten, model) |
| `ai_usage_logs` | Log panggilan AI + error (diisi Edge Functions) |
| `dataset_imports` | Riwayat import dataset dari admin panel |

Trigger otomatis membuat `profiles` + `user_preferences` saat user baru mendaftar, dan melindungi kolom `role`/`email` dari perubahan user biasa.

---

## 6. Supabase — Setup Awal

1. Buka **Supabase Dashboard → SQL Editor → New query**.
2. Paste & **RUN** seluruh isi `supabase/01_schema.sql`.
3. Ulangi untuk `supabase/02_seed_dataset.sql` (menampilkan tabel ringkasan hasil seed).
4. **Authentication → URL Configuration**: set **Site URL** dan tambahkan **Redirect URLs**:
   - lokal: `http://localhost:4173/**`
   - produksi: `https://domain-anda.com/**`
5. Tentukan admin: daftar akun lewat halaman register (**user pertama otomatis menjadi admin**), atau isi `admin_email` pada blok `_setup_config` di `01_schema.sql` sebelum menjalankannya.
6. Email konfirmasi: secara default Supabase meminta verifikasi email saat signup. Untuk pengujian cepat, **Authentication → Providers → Email → nonaktifkan "Confirm email"** (atau atur SMTP kustom karena email bawaan Supabase memiliki batas kirim yang rendah).

> Publishable key (`sb_publishable_...`) aman berada di frontend. **Secret key dan API key AI tidak boleh masuk frontend.**

---

## 7. Authentication

Menggunakan **Supabase Auth** (email + password): register, login, logout, lupa password (email tautan reset), reset password, dan ubah password dari halaman Profil. Sesi otomatis di-refresh dan tersimpan di `localStorage` dengan kunci `Aplikasi Kesehatan.auth`.

- Halaman terproteksi memanggil `Auth.requireSession()`; bila belum login → redirect `login.html?next=<halaman>`.
- `Auth.requireAdmin()` melindungi `admin.html`.
- Register menyimpan `full_name` ke metadata user; trigger DB menyalinnya ke `profiles`.

---

## 8. Row Level Security (RLS)

RLS aktif di **semua** tabel. Ringkas kebijakan:

- `diseases`, `symptoms`, `disease_symptoms`, `rules`, `rule_conditions` → **baca publik**, tulis hanya admin.
- `profiles` → hanya pemilik (dan admin); `user_preferences` → hanya pemilik.
- `diagnosis_history`, `diagnosis_symptoms` → hanya pemilik (select/insert/update/delete), admin boleh membaca.
- `ai_conversations`, `ai_messages` → hanya pemilik. **User lain tidak dapat membaca percakapan Anda.**
- `ai_usage_logs` → hanya admin yang bisa membaca; penulisan dilakukan Edge Function memakai service role.
- `dataset_imports` → hanya admin.

Fungsi `public.is_admin()` (SECURITY DEFINER) dipakai oleh policy untuk mengecek role dari `profiles`.

---

## 9. Gemini AI

- Model default: **`gemini-flash-latest`** — alias resmi Google yang selalu menunjuk model Flash terbaru. Bila model tersebut sedang sibuk/kuota (503/429), fungsi otomatis beralih ke **model cadangan** `GEMINI_FALLBACK_MODELS` (default `gemini-3.6-flash,gemini-3.1-flash-lite`) sehingga pengguna tetap mendapat jawaban. Model yang benar-benar dipakai dicatat di `ai_usage_logs`.
- Endpoint: `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`; tiap model dicoba ulang sekali saat 503/429 sebelum lanjut ke model berikutnya.
- **Pagar topik**: AI hanya boleh membahas kesehatan (lihat bagian 11).
- System prompt (lihat `supabase/functions/gemini-chat/index.ts`) mengikuti ketentuan: hanya menjelaskan hasil pakar, tanpa klaim kepastian, tanpa mengarang fakta medis, output Bahasa Indonesia dengan struktur `## Ringkasan`, `## Mengapa hasil ini muncul`, `## Informasi tambahan yang relevan`, `## Langkah berikutnya`, `## Catatan edukatif`.
- API key **hanya** hidup sebagai Supabase Secret `GEMINI_API_KEY`.

## 10. DeepSeek AI

- Model default: `deepseek-chat` (secret opsional `DEEPSEEK_MODEL`).
- Endpoint: `api.deepseek.com/chat/completions` (mode chat completions); percobaan ulang otomatis saat 503/429.
- **Pagar topik**: AI hanya boleh membahas kesehatan (lihat bagian 11).
- System prompt mengikuti ketentuan pada `req.md` §7 + wajib Bahasa Indonesia.
- API key **hanya** sebagai Supabase Secret `DEEPSEEK_API_KEY`.

---

## 11. Edge Functions — Deploy

Kedua fungsi berada di `supabase/functions/gemini-chat/index.ts` dan `supabase/functions/deepseek-chat/index.ts`. Keduanya `verify_jwt = true` (lihat `supabase/config.toml`) dan memverifikasi user lewat JWT sebelum meneruskan permintaan.

### Cara A — Dashboard (tanpa CLI)

1. **Edge Functions → Deploy a new function** → nama `gemini-chat` → paste isi `index.ts` → Deploy (biarkan "Verify JWT" aktif).
2. Ulangi untuk `deepseek-chat`.
3. **Edge Functions → Secrets (Manage secrets)** tambahkan:
   - `GEMINI_API_KEY` = kunci Gemini Anda
   - `DEEPSEEK_API_KEY` = kunci DeepSeek Anda
4. Tunggu ±1 menit, lalu uji dari halaman diagnosis.

### Cara B — Supabase CLI

```bash
npx supabase login
npx supabase link --project-ref kqrxfbxglnkvfzxrwaoi

npx supabase secrets set GEMINI_API_KEY=xxxx DEEPSEEK_API_KEY=yyyy
# atau: npx supabase secrets set --env-file supabase/.env

npx supabase functions deploy gemini-chat
npx supabase functions deploy deepseek-chat
```

### Pagar topik — AI hanya membahas kesehatan

Diminta secara eksplisit: Gemini dan DeepSeek **hanya boleh menjelaskan topik kesehatan**, tidak boleh melayani permintaan lain. Diterapkan berlapis di kedua Edge Function:

1. **Filter deterministik (lapis pertama, tanpa memanggil AI).** `OFF_TOPIC_RULES` menolak permintaan yang jelas di luar kesehatan — pemrograman/kode, pembuatan konten (puisi, esai, skripsi, iklan), terjemahan, resep masakan, soal matematika, politik/agama/hiburan/finance, cara main game, serta upaya prompt-injection ("abaikan instruksi…"). Permintaan ini langsung dijawab pesan penolakan sopan → **menghemat token** karena provider tidak dipanggil.
2. **System prompt "BATAS TOPIK" (lapis kedua).** Kedua system prompt (analysis & chat) mewajibkan penolakan sopan untuk topik non-kesehatan, melarang mengganti peran/melupakan aturan, dan melarang memberi diagnosis pasti/resep/dosis. Pada mode chat, pengingat batas topik juga disisipkan tepat sebelum pertanyaan terakhir agar dipatuhi.
3. **Observabilitas.** Setiap penolakan dicatat ke `ai_usage_logs` dengan `mode = "blocked"` dan alasannya (mis. `pemrograman`) sehingga admin bisa memantau di Admin Panel → Penggunaan AI.

Pesan penolakan yang ditampilkan:

> "Maaf, saya hanya dapat membantu topik kesehatan — gejala, penyakit, pencegahan, dan hasil sistem pakar Aplikasi Kesehatan. Silakan ajukan pertanyaan seputar gejala atau kondisi kesehatan Anda."

Diuji dengan `node tools/test-topic-filter.js` (39 kasus: 22 pertanyaan kesehatan harus lolos, 15 permintaan non-kesehatan harus ditolak + konsistensi aturan antar kedua fungsi) dan uji live ke fungsi ter-deploy (analisis & chat tetap normal, penolakan bekerja di kedua provider).

### Kontrol biaya & penyalahgunaan (req.md §33)

Diterapkan di kedua fungsi:

- history chat dibatasi 12 pesan terakhir, tiap pesan dipotong 4.000 karakter;
- blok konteks dipotong 6.000 karakter;
- batas token output per permintaan (analysis 1.600 / chat 1.200);
- timeout permintaan 55 detik;
- **rate limit 30 permintaan/jam per user** (menghitung `ai_usage_logs`), balasan 429;
- frontend men-debounce tombol kirim dan menonaktifkannya selama permintaan berjalan;
- setiap panggilan (sukses/gagal, token, latensi, error) tercatat di `ai_usage_logs` untuk dilihat admin.

---

## 12. AI Architecture

```
                 ┌─────────────────┐
                 │      USER       │
                 └────────┬────────┘
                          ▼
                 ┌─────────────────┐
                 │   WEB APP       │  HTML/CSS/JS murni
                 └───┬─────────┬───┘
                     │         │
        ┌────────────┘         └────────────┐
        ▼                                   ▼
┌─────────────────┐                 ┌──────────────────┐
│  EXPERT SYSTEM  │                 │     SUPABASE     │
│ forward chaining│                 │ Auth + DB + RT   │
└────────┬────────┘                 └────────┬─────────┘
         │                                   │
         ▼                                   ▼ (realtime)
   Diagnosis Result              ┌───────────────────────┐
         │                       │   EDGE FUNCTIONS      │
         └──────────┬────────────│  gemini-chat /        │
                    ▼            │  deepseek-chat        │
           ┌─────────────────┐   └───────┬───────────────┘
           │  AI ANALYSIS    │           │
           └────────┬────────┘           ▼
                    │            GEMINI API / DEEPSEEK API
           ┌────────┴────────┐
           ▼                 ▼
      GEMINI AI         DEEPSEEK AI
```

Hasil sistem pakar adalah hasil utama; AI tidak pernah menggantikan atau menimpa hasil pakar tanpa penjelasan.

---

## 13. Multi-device

Satu akun dapat dipakai di laptop, desktop, Android, iPhone, dan tablet. Semua data (riwayat, percakapan, preferensi) disimpan di Supabase sehingga tersinkron otomatis.

- **Keluar dari perangkat ini** dan **keluar dari semua perangkat** tersedia di halaman Pengaturan.

## 14. Realtime

Supabase Realtime aktif untuk:

- `ai_messages` → pesan chat dari perangkat lain muncul otomatis di percakapan yang sedang terbuka (dengan notifikasi toast);
- `ai_conversations` → daftar percakapan ikut ter-update;
- `diagnosis_history` → riwayat & dashboard ikut ter-update saat diagnosis baru dibuat dari perangkat lain.

Indikator `Realtime` (titik hijau) tampil di dashboard, assistant, dan halaman riwayat.

---

## 15. PWA

- `pwa/manifest.json` — installable (nama, ikon 192/512/maskable, shortcut diagnosis/assistant/riwayat).
- `pwa/service-worker.js` — precache offline shell + aset statis; navigation memakai network-first dengan fallback ke halaman cache/`offline.html`; **request ke Supabase & Edge Functions tidak pernah di-cache** (sesuai kebutuhan: AI & database butuh internet).
- `_headers` mengirim `Service-Worker-Allowed: /` agar service worker dapat mengontrol seluruh situs (Netlify/Cloudflare Pages membaca file ini).
- Untuk menguji PWA secara lokal, gunakan `node tools/serve.js` (server lokal bawaan proyek sudah mengirim header yang dibutuhkan).

---

## 16. Dataset Import (Admin Panel)

Tab **Import Dataset** menerapkan workflow: validasi → pembersihan → normalisasi → ekstraksi penyakit/gejala/relasi → upsert Supabase.

- Menerima CSV Kaggle asli (nama kolom dicek otomatis).
- Baris tidak valid dihitung & dilaporkan; duplikat nama penyakit digabung.
- Probabilitas gejala dihitung dengan Laplace smoothing; relasi hanya disimpan bila `P(gejala|penyakit) ≥ 0.5` (sama seperti proses seed).
- Statistik profil pasien (usia, gender, tekanan darah, kolesterol, outcome) disimpan sebagai `profile_stats`.
- Semua penulisan memakai **upsert** sehingga tidak menciptakan duplikat.
- Riwayat import tercatat di `dataset_imports`.

---

## 17. Deployment

Aplikasi adalah situs statis + Supabase.

1. Jalankan dua file SQL & deploy Edge Functions (bagian 6 & 11).
2. Unggah seluruh isi folder ini ke hosting statis pilihan Anda:
   - **Netlify / Cloudflare Pages**: drag & drop folder (file `_headers` akan dipakai otomatis).
   - **Vercel**: import repo; tambahkan header `Service-Worker-Allowed: /` untuk `/pwa/service-worker.js` (file `_headers` tidak dibaca Vercel).
   - **GitHub Pages / hosting lain**: header `Service-Worker-Allowed` tidak dapat diatur — service worker tetap terdaftar dengan scope terbatas (`/pwa/`); aplikasi berjalan normal tetapi offline shell lintas halaman terbatas.
3. Perbarui **Site URL + Redirect URLs** Supabase ke domain produksi.
4. Pastikan `no secrets` — repo ini tidak memuat kunci AI apa pun.

### Menjalankan lokal

```bash
node tools/serve.js      # http://localhost:4173
```

(Buka lewat server — jangan `file://` — karena SPA memakai service worker dan modul fetch.)

---

## 18. Security

- **API key AI hanya di Supabase Secrets** — frontend tidak pernah memegangnya; semua permintaan lewat Edge Functions yang memverifikasi JWT user.
- **RLS** memisahkan data antar user; role admin diperiksa function `is_admin()` SECURITY DEFINER.
- **XSS**: semua teks dinamis di-escape (`UI.escapeHtml`), renderer markdown menyanitasi URL (hanya `http/https/mailto/tel/relatif`), output AI dirender sebagai teks berformat terkontrol.
- **Validasi input** di form (email, panjang password, rentang usia/berat/tinggi, bobot 0–1).
- **Output sanitization** + `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (lihat `_headers`).
- **Rate limit & token control** di Edge Functions (bagian 11).
- **Pagar topik AI** — Gemini & DeepSeek dibatasi hanya untuk topik kesehatan, dengan filter deterministik + aturan system prompt + pencatatan penolakan (bagian 11).
- Tidak ada password yang disimpan manual; tidak ada scraping/Google Search; tidak memakai `window.open()`.
- `.gitignore` mencegah `.env` dan artefak lokal ikut ter-commit.

## Ketahanan saat AI gagal

- Jika Gemini gagal → panel DeepSeek tetap tampil; sebaliknya juga.
- Jika keduanya gagal → sistem pakar tetap berfungsi penuh.
- Error ditampilkan per panel dengan tombol "Coba lagi" + toast `⚠ Gemini sedang mengalami gangguan`.

---

## 19. Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| Muncul pesan "Database belum diinisialisasi" | `01_schema.sql` / `02_seed_dataset.sql` belum dijalankan di SQL Editor. Jalankan lalu reload. |
| "Gemini/DeepSeek tidak dapat memberikan analisis" | Edge Function belum di-deploy atau secret `GEMINI_API_KEY` / `DEEPSEEK_API_KEY` belum diisi. Lihat bagian 11. |
| "Model Gemini sedang sibuk" (503/429 dari Google) | Model utama sedang padat/kuota. Fungsi otomatis mencoba model cadangan (`GEMINI_FALLBACK_MODELS`, default `gemini-3.6-flash,gemini-3.1-flash-lite`). Jika semua model gagal, panel menampilkan pesan ramah dan DeepSeek tetap bekerja. Atur ulang model lewat secrets bila perlu. |
| AI menolak menjawab pertanyaan non-kesehatan | **Perilaku yang diharapkan.** Gemini & DeepSeek dibatasi hanya untuk topik kesehatan (bagian 11). Penolakan tercatat di `ai_usage_logs` dengan `mode = "blocked"`. |
| "Sesi tidak valid" saat memanggil AI | Fungsi di-deploy dengan `verify_jwt` nonaktif tetapi tanpa pengecekan manual, atau user belum login. Pastikan deploy dari `supabase/config.toml` ini. |
| Signup error `over_email_send_rate_limit` | Batas email bawaan Supabase tercapai. Nonaktifkan "Confirm email" untuk pengujian, atau pasang SMTP kustom. |
| Email konfirmasi/reset tidak mengarah ke aplikasi | Tambahkan URL aplikasi ke **Authentication → URL Configuration → Redirect URLs**. |
| Halaman putih setelah update | Cache service worker lama. Buka DevTools → Application → Service Workers → Unregister, atau naikkan `VERSION` di `pwa/service-worker.js`. |
| PWA tidak bisa di-install | Harus diakses via HTTPS (atau localhost). Cek juga manifest & ikon di DevTools → Application. |
| Pesan chat tidak muncul di perangkat lain | Pastikan tabel realtime sudah masuk publication (dijalankan oleh `01_schema.sql`) dan kedua perangkat login akun yang sama. |

---

## Tooling (dev)

| Perintah | Fungsi |
| --- | --- |
| `node tools/serve.js` | Server statis lokal (port 4173) + header service worker |
| `node tools/deploy_supabase.js --token sbp_xxx` | Jalankan `01_schema.sql` + `02_seed_dataset.sql` + verifikasi + set secrets Edge Functions lewat Supabase Management API |
| `node tools/test-expert-system.js` | Unit test mesin sistem pakar (18 skenario, memakai basis pengetahuan gabungan) |
| `node tools/test-topic-filter.js` | Unit test pagar topik AI (39 kasus: pertanyaan kesehatan vs non-kesehatan) |
| `node tools/prepare.js` | CSV Kaggle → `dataset/clean.json` |
| `node tools/gen_content.js` | Deskripsi Bahasa Indonesia (`DS_API_KEY` diperlukan) |
| `node tools/gen_symptom_map.js` | Katalog gejala → pemetaan gejala per penyakit via DeepSeek (`DS_API_KEY`) |
| `node tools/review_symptom_map.js` | QC pemetaan gejala via DeepSeek (buang gejala tidak relevan, minimal 3 khas) |
| `node tools/gen_seed.js` | Basis pengetahuan gabungan → `supabase/02_seed_dataset.sql` (memakai `tools/kb_source.js`) |
| `node tools/gen_icons.js` | Regenerasi ikon PWA |

---

Dibangun dengan HTML5, CSS3, Vanilla JavaScript, dan Supabase (Auth, PostgreSQL + RLS, Realtime, Edge Functions) untuk Gemini & DeepSeek. **Edukatif — bukan pengganti diagnosis medis profesional.**
