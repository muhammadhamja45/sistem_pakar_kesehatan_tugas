# MASTER PROMPT
# SISTEM PAKAR DIAGNOSIS PENYAKIT
## Kaggle Dataset + Forward Chaining + Gemini AI + DeepSeek AI + Supabase + PWA

Anda adalah senior full-stack web developer, software architect, database engineer, UI/UX designer, dan system analyst.

Buatkan aplikasi web **Sistem Pakar Diagnosis Penyakit Berdasarkan Gejala** yang benar-benar functional, bukan sekadar prototype atau mockup.

Aplikasi harus menggunakan:

- HTML5
- CSS3
- JavaScript Vanilla / JavaScript murni
- Supabase PostgreSQL
- Supabase Authentication
- Supabase Realtime
- Supabase Edge Functions
- Gemini API
- DeepSeek API
- Progressive Web App (PWA)

## DILARANG

Jangan menggunakan:

- React
- Vue
- Angular
- Next.js
- Nuxt
- Svelte
- Tailwind CSS
- Bootstrap
- jQuery
- frontend framework lainnya
- Python
- Flask
- Django
- Laravel
- Node.js sebagai backend aplikasi
- Express
- database lokal
- Google Search integration
- Google scraping
- `window.open()` untuk pencarian Google

Frontend harus benar-benar:

**HTML + CSS + Vanilla JavaScript.**

Backend/data service menggunakan:

**Supabase.**

---

# 1. TUJUAN APLIKASI

Buat aplikasi Sistem Pakar yang dapat membantu user melakukan analisis awal berdasarkan gejala yang dipilih.

Aplikasi memiliki tiga mesin analisis:

### ENGINE 1 — EXPERT SYSTEM

Sistem Pakar berbasis:

- Knowledge Base
- Rule
- Forward Chaining
- Weighted Matching / Confidence Score

Ini merupakan **mesin utama sistem**.

### ENGINE 2 — GEMINI AI

Gemini digunakan sebagai AI assistant untuk:

- menjelaskan hasil sistem pakar
- menganalisis context
- memberikan informasi edukatif
- menjawab pertanyaan user
- memberikan analisis tambahan

### ENGINE 3 — DEEPSEEK AI

DeepSeek digunakan sebagai AI assistant untuk:

- menjelaskan hasil sistem pakar
- memberikan analisis alternatif
- menjawab pertanyaan user
- memberikan informasi edukatif

Gemini dan DeepSeek bukan pengganti sistem pakar.

---

# 2. SUMBER DATASET

Gunakan dataset Kaggle:

**Disease Symptoms and Patient Profile Dataset**

URL:

https://www.kaggle.com/datasets/uom190346a/disease-symptoms-and-patient-profile-dataset

Dataset harus menjadi salah satu sumber utama knowledge base.

Jangan sekadar menyimpan file CSV di frontend.

Dataset harus:

```text
Kaggle
↓
CSV
↓
Cleaning
↓
Normalization
↓
Validation
↓
Mapping
↓
Supabase PostgreSQL
↓
Knowledge Base
↓
Expert System
```

---

# 3. PENTING — DATASET VS SISTEM PAKAR

Jangan menganggap dataset machine learning otomatis menjadi sistem pakar.

Data Kaggle harus diproses menjadi:

### FACTS

Contoh:

```text
Fever = TRUE
Cough = TRUE
Fatigue = TRUE
```

### KNOWLEDGE

Contoh:

```text
Disease A
    ├── Fever
    ├── Cough
    └── Fatigue
```

### RULES

Contoh:

```text
IF Fever
AND Cough
AND Fatigue
THEN Disease A
```

### INFERENCE ENGINE

Engine memproses fakta user terhadap rules.

### RESULT

Menghasilkan ranking penyakit.

---

# 4. ALUR UTAMA

Flow utama aplikasi:

```text
USER
 ↓
REGISTER / LOGIN
 ↓
DASHBOARD
 ↓
DIAGNOSIS
 ↓
PATIENT PROFILE
 ↓
SELECT SYMPTOMS
 ↓
EXPERT SYSTEM
 ↓
FORWARD CHAINING
 ↓
WEIGHT / CONFIDENCE CALCULATION
 ↓
DIAGNOSIS RESULT
 ↓
┌──────────────────────┐
│ GEMINI AI            │
│ DEEPSEEK AI          │
└──────────────────────┘
 ↓
AI ANALYSIS
 ↓
AI CHAT
 ↓
SAVE HISTORY
 ↓
SUPABASE
 ↓
REALTIME SYNC
```

---

# 5. USER ROLES

Minimal terdapat dua role:

## USER

Dapat:

- register
- login
- logout
- diagnosis
- melihat symptoms
- melihat diseases
- menggunakan AI
- menggunakan Gemini
- menggunakan DeepSeek
- menggunakan Both
- melihat history
- menggunakan multi-device
- mengubah profile
- menggunakan PWA
- membaca documentation

## ADMIN

Dapat:

- semua fitur user
- mengelola diseases
- mengelola symptoms
- mengelola disease-symptom relationships
- mengelola rules
- mengelola weights
- import dataset
- melihat statistik
- melihat user statistics
- melihat diagnosis statistics
- melihat AI usage
- melihat API errors

---

# 6. AUTHENTICATION

Gunakan Supabase Auth.

Fitur:

- Register
- Login
- Logout
- Forgot Password
- Reset Password
- Change Password
- Update Profile

Optional:

Google OAuth.

Jangan membuat sistem password sendiri.

Jangan menyimpan password ke tabel custom.

Gunakan Supabase Auth.

---

# 7. MULTI USER

Aplikasi harus mendukung banyak user secara bersamaan.

Contoh:

```text
User A
User B
User C
User D
```

Setiap user mempunyai data sendiri.

User A tidak boleh melihat data User B.

Data yang harus terisolasi:

- profile
- diagnosis history
- diagnosis symptoms
- AI conversations
- AI messages
- user preferences

Gunakan:

**Supabase Row Level Security (RLS).**

---

# 8. MULTI DEVICE

Satu account dapat digunakan pada:

- laptop
- desktop
- Android
- iPhone
- tablet

Contoh:

```text
              USER ACCOUNT
                    │
       ┌────────────┼────────────┐
       ↓            ↓            ↓
     Laptop        HP         Tablet
       │            │            │
       └────────────┼────────────┘
                    ↓
                SUPABASE
                    ↓
                 REALTIME
```

Data harus tersinkronisasi melalui Supabase.

Jangan menyimpan data penting hanya di localStorage.

localStorage hanya boleh digunakan untuk:

- theme
- UI preference
- temporary cache
- temporary draft

---

# 9. DATABASE SUPABASE

Gunakan PostgreSQL melalui Supabase.

Minimal tabel:

```text
profiles

diseases

symptoms

disease_symptoms

rules

rule_conditions

diagnosis_history

diagnosis_symptoms

ai_conversations

ai_messages

user_preferences

system_logs
```

---

# 10. TABLE PROFILES

Struktur:

```text
profiles

id UUID PRIMARY KEY
email TEXT
full_name TEXT
avatar_url TEXT
role TEXT
created_at TIMESTAMP
updated_at TIMESTAMP
```

`id` harus berhubungan dengan:

```text
auth.users.id
```

Role:

```text
user
admin
```

---

# 11. TABLE DISEASES

```text
diseases

id UUID PRIMARY KEY
name TEXT NOT NULL
description TEXT
category TEXT
prevention TEXT
created_at TIMESTAMP
updated_at TIMESTAMP
```

---

# 12. TABLE SYMPTOMS

```text
symptoms

id UUID PRIMARY KEY
name TEXT NOT NULL
description TEXT
category TEXT
created_at TIMESTAMP
updated_at TIMESTAMP
```

---

# 13. TABLE DISEASE_SYMPTOMS

```text
disease_symptoms

id UUID PRIMARY KEY
disease_id UUID
symptom_id UUID
weight NUMERIC
created_at TIMESTAMP
```

Relationship:

```text
disease
   │
   └── disease_symptoms
              │
              └── symptom
```

Tambahkan unique constraint agar kombinasi:

```text
disease_id + symptom_id
```

tidak duplicate.

---

# 14. TABLE RULES

```text
rules

id UUID PRIMARY KEY
disease_id UUID
rule_name TEXT
priority INTEGER
description TEXT
created_at TIMESTAMP
updated_at TIMESTAMP
```

---

# 15. TABLE RULE_CONDITIONS

```text
rule_conditions

id UUID PRIMARY KEY
rule_id UUID
symptom_id UUID
operator TEXT
weight NUMERIC
created_at TIMESTAMP
```

Operator minimal:

```text
AND
OR
```

---

# 16. TABLE DIAGNOSIS_HISTORY

```text
diagnosis_history

id UUID PRIMARY KEY
user_id UUID
created_at TIMESTAMP
result JSONB
top_disease_id UUID
confidence NUMERIC
expert_system_result JSONB
gemini_analysis TEXT
deepseek_analysis TEXT
notes TEXT
```

---

# 17. TABLE DIAGNOSIS_SYMPTOMS

```text
diagnosis_symptoms

id UUID PRIMARY KEY
diagnosis_id UUID
symptom_id UUID
created_at TIMESTAMP
```

---

# 18. TABLE AI_CONVERSATIONS

```text
ai_conversations

id UUID PRIMARY KEY
user_id UUID
title TEXT
provider TEXT
created_at TIMESTAMP
updated_at TIMESTAMP
```

Provider:

```text
gemini
deepseek
both
```

---

# 19. TABLE AI_MESSAGES

```text
ai_messages

id UUID PRIMARY KEY
conversation_id UUID
user_id UUID
provider TEXT
role TEXT
content TEXT
created_at TIMESTAMP
```

Role:

```text
user
assistant
system
```

---

# 20. TABLE USER_PREFERENCES

```text
user_preferences

id UUID PRIMARY KEY
user_id UUID
theme TEXT
language TEXT
created_at TIMESTAMP
updated_at TIMESTAMP
```

---

# 21. ROW LEVEL SECURITY

WAJIB mengaktifkan RLS.

User hanya dapat:

```text
SELECT own data
INSERT own data
UPDATE own data
DELETE own data
```

Untuk:

```text
diagnosis_history
diagnosis_symptoms
ai_conversations
ai_messages
user_preferences
```

Dataset:

```text
diseases
symptoms
disease_symptoms
```

dapat dibuat public read-only untuk user authenticated.

Admin dapat melakukan CRUD terhadap knowledge base.

---

# 22. EXPERT SYSTEM

Buat module:

```text
/js/expert-system.js
```

Function utama:

```javascript
analyzeSymptoms(symptoms, patientProfile)
```

Input:

```text
symptoms
patient profile
```

Process:

```text
1. Load disease data
2. Load symptom relationships
3. Load weights
4. Load rules
5. Convert user selections to facts
6. Run Forward Chaining
7. Calculate matched symptoms
8. Calculate missing symptoms
9. Calculate score
10. Rank diseases
11. Return result
```

---

# 23. FORWARD CHAINING

Implementasikan reasoning:

```text
FACTS
 ↓
RULE MATCHING
 ↓
NEW FACT
 ↓
RULE MATCHING
 ↓
CONCLUSION
```

Contoh:

```text
FACT:

Fever
Cough
Fatigue
```

Rule:

```text
IF Fever AND Cough
THEN Respiratory Symptom Pattern
```

Kemudian:

```text
IF Respiratory Symptom Pattern
AND Fatigue
THEN Disease A
```

Sistem dapat melakukan chaining beberapa tahap.

---

# 24. WEIGHT / CONFIDENCE

Gunakan weight dari:

```text
disease_symptoms.weight
```

untuk menghitung tingkat kecocokan.

Contoh:

```text
Disease A:

Fever = 0.9
Cough = 0.8
Fatigue = 0.7
```

Jika user memilih:

```text
Fever
Cough
Fatigue
```

maka score dihitung berdasarkan bobot yang telah disimpan.

Jangan hardcode formula di dokumentasi.

Formula yang digunakan harus dijelaskan dan konsisten dengan implementation.

---

# 25. EXPERT SYSTEM RESULT

Return:

```javascript
[
  {
    disease_id: "...",
    disease_name: "Disease A",
    score: 0.82,
    confidence: 82,
    matched_symptoms: [],
    missing_symptoms: [],
    matched_rules: []
  }
]
```

Urutkan berdasarkan:

```text
confidence DESC
```

---

# 26. HASIL DIAGNOSIS UI

Tampilkan:

```text
HASIL SISTEM PAKAR

Disease A

82%

Matched Symptoms

✓ Fever
✓ Cough
✓ Fatigue

Missing Symptoms

○ Headache
○ Nausea
```

Kemudian:

```text
Mengapa hasil ini muncul?

Rule #12:

Fever
+
Cough
+
Fatigue

→ Disease A
```

---

# 27. DISCLAIMER

Selalu tampilkan:

> Hasil aplikasi ini merupakan informasi edukatif berdasarkan data dan rule yang digunakan. Hasil ini bukan diagnosis medis final dan tidak menggantikan pemeriksaan oleh tenaga kesehatan profesional.

---

# 28. DIAGNOSIS PAGE

Buat halaman:

```text
diagnosis.html
```

Gunakan wizard.

## STEP 1 — PROFILE

Form:

```text
Age
Gender
Weight
Height
```

Jika dataset mempunyai atribut pasien lain yang relevan, tambahkan secara dinamis.

---

# 29. STEP 2 — SYMPTOMS

Tampilkan semua gejala dalam card.

Card:

```text
┌─────────────────────────────┐
│ 🤒                          │
│ Fever                       │
│ Demam                       │
│                             │
│ [ Detail ]     [ Select ]   │
└─────────────────────────────┘
```

---

# 30. SEARCH SYMPTOMS

Tambahkan:

```text
Search symptoms...
```

Search realtime menggunakan Vanilla JS.

Filter:

```text
All
Selected
Unselected
Category
```

---

# 31. SYMPTOM MODAL

Ketika klik:

**Detail**

buka modal:

```text
FEVER

Description
...

Category
...

Associated Diseases
...

[Close]
```

Data berasal dari Supabase.

---

# 32. SELECTED SYMPTOMS

Tampilkan:

```text
Selected Symptoms: 4
```

User dapat remove symptom.

Contoh:

```text
Fever        ×
Cough        ×
Fatigue      ×
Headache     ×
```

---

# 33. ANALYZE BUTTON

Tombol:

```text
[ Analyze Symptoms ]
```

Ketika diklik:

```text
Loading...

Running Expert System...
```

Kemudian:

```text
Expert System Result
```

---

# 34. GEMINI AI

Gemini digunakan untuk analisis tambahan.

Jangan panggil Gemini langsung dari browser.

Gunakan:

```text
Frontend
 ↓
Supabase Edge Function
 ↓
Gemini API
 ↓
Supabase Edge Function
 ↓
Frontend
```

Secret:

```text
GEMINI_API_KEY
```

Simpan di Supabase Secrets.

---

# 35. DEEPSEEK AI

DeepSeek digunakan untuk analisis tambahan.

Gunakan:

```text
Frontend
 ↓
Supabase Edge Function
 ↓
DeepSeek API
 ↓
Supabase Edge Function
 ↓
Frontend
```

Secret:

```text
DEEPSEEK_API_KEY
```

Simpan di Supabase Secrets.

---

# 36. DILARANG EXPOSE API KEY

Jangan:

```javascript
const GEMINI_API_KEY = "...";
```

Jangan:

```javascript
const DEEPSEEK_API_KEY = "...";
```

Jangan commit key ke GitHub.

---

# 37. AI CONTEXT

Kirim ke AI:

```text
Patient Profile
Selected Symptoms
Expert System Result
Confidence
Matched Symptoms
Missing Symptoms
Top Diseases
User Question
Relevant Conversation History
```

Jangan mengirim seluruh database.

---

# 38. GEMINI SYSTEM PROMPT

Gunakan konsep:

```text
You are an educational health information assistant.

The primary result is generated by a rule-based expert system.

Your role is to explain and interpret the result.

Do not claim certainty about diagnosis.

Do not invent medical facts.

Use the provided symptoms and expert-system result as context.

Explain why the result may have occurred.

Explain the relevant symptoms.

Provide educational information.

Recommend appropriate next steps.

If symptoms may indicate an emergency, recommend immediate professional medical attention.

The application is educational and does not replace professional medical diagnosis.
```

---

# 39. DEEPSEEK SYSTEM PROMPT

Gunakan konsep:

```text
You are an educational health information assistant.

The primary result is generated by a rule-based expert system.

Explain the result using the provided context.

Do not claim certainty.

Do not invent medical information.

Do not override the expert-system result without explaining the reasoning.

Provide educational information.

Provide appropriate next steps.

If symptoms may indicate an emergency, recommend immediate professional medical assistance.

The application does not replace professional medical diagnosis.
```

---

# 40. AI PROVIDER SELECTOR

Pada AI Assistant:

```text
[ Gemini ]

[ DeepSeek ]

[ Both ]
```

Jika Gemini:

```text
question → Gemini
```

Jika DeepSeek:

```text
question → DeepSeek
```

Jika Both:

```text
question
   ├── Gemini
   └── DeepSeek
```

Jalankan secara parallel jika aman.

---

# 41. AI COMPARISON

Jika user memilih Both, tampilkan:

```text
┌───────────────────────┬───────────────────────┐
│       GEMINI          │       DEEPSEEK        │
│                       │                       │
│ Analysis              │ Analysis              │
│                       │                       │
│ Explanation           │ Explanation           │
│                       │                       │
│ Recommendation        │ Recommendation        │
└───────────────────────┴───────────────────────┘
```

Kemudian:

```text
COMMON POINTS

...

DIFFERENCES

...
```

Jangan menentukan AI mana yang paling benar secara otomatis.

---

# 42. AI CHAT

Buat:

```text
assistant.html
```

UI:

```text
AI Assistant

Provider:

[ Gemini ]
[ DeepSeek ]
[ Both ]

Conversation

──────────────────────────

User:
Saya mengalami demam dan batuk.

Gemini:
...

DeepSeek:
...

──────────────────────────

[ Type your question... ]

[ Send ]
```

---

# 43. CHAT HISTORY

User dapat:

- New Chat
- Rename Chat
- Delete Chat
- Open Chat
- Continue Chat

Sidebar:

```text
Recent Conversations

Diagnosis - Oct 6
Symptoms Question
Disease Explanation
General Health Question
```

---

# 44. REALTIME CHAT

Gunakan Supabase Realtime.

Jika conversation yang sama dibuka di:

```text
Laptop
+
HP
```

maka message baru harus muncul di kedua device.

---

# 45. DIAGNOSIS HISTORY

Buat:

```text
history.html
```

Tampilkan:

```text
Diagnosis History

06 Oct 2026

Disease A
82%

Fever
Cough
Fatigue

Gemini ✓
DeepSeek ✓

[View Detail]
```

---

# 46. HISTORY DETAIL

Ketika user klik:

```text
View Detail
```

tampilkan:

```text
Patient Profile

Selected Symptoms

Expert System Result

Gemini Analysis

DeepSeek Analysis

Created At
```

---

# 47. DASHBOARD

Dashboard:

```text
Total Diagnosis
Total AI Conversations
Latest Diagnosis
Most Selected Symptoms
Recent Activity
```

Gunakan card.

---

# 48. DISEASE PAGE

Buat:

```text
diseases.html
```

Fitur:

- search
- filter
- disease cards
- detail modal/page

Card:

```text
Disease A

Category
Respiratory

Symptoms
5

[View Details]
```

---

# 49. SYMPTOMS PAGE

Buat:

```text
symptoms.html
```

Tampilkan:

- symptom cards
- category
- description
- associated diseases

---

# 50. ADMIN DASHBOARD

Buat admin panel.

Menu:

```text
Admin Dashboard
Diseases
Symptoms
Disease Relationships
Rules
Dataset Import
Users
Diagnosis Statistics
AI Usage
System Logs
```

---

# 51. DATASET IMPORT

Admin dapat import CSV.

Flow:

```text
Upload CSV
 ↓
Validate
 ↓
Preview
 ↓
Clean
 ↓
Normalize
 ↓
Import
```

Sebelum import tampilkan preview:

```text
Rows detected: 1000
Valid rows: 980
Invalid rows: 20
Duplicates: 10
```

Admin harus dapat membatalkan import sebelum commit.

---

# 52. DATA VALIDATION

Validasi:

- missing values
- duplicate diseases
- duplicate symptoms
- duplicate relationships
- invalid references
- orphan records
- malformed data

---

# 53. ADMIN STATISTICS

Tampilkan:

```text
Diseases
Symptoms
Rules
Relationships
Users
Diagnoses
AI Conversations
Gemini Requests
DeepSeek Requests
```

---

# 54. SECURITY

WAJIB:

- RLS
- Supabase Auth
- Edge Functions
- secret management
- input validation
- output sanitization
- XSS protection
- authorization
- user isolation

Jangan menggunakan:

```text
innerHTML
```

untuk data user tanpa sanitization.

Lebih aman gunakan:

```text
textContent
```

untuk plain text.

---

# 55. RATE LIMITING / COST CONTROL

Untuk AI:

- batasi request
- batasi token
- batasi context
- truncate history
- jangan mengirim seluruh conversation
- tampilkan loading
- cegah double submit
- disable send button selama request berlangsung

Jika request sedang berjalan:

```text
Sending...
```

button tidak boleh dapat ditekan berkali-kali.

---

# 56. ERROR HANDLING

Jika Gemini gagal:

```text
Gemini sedang tidak tersedia.
Silakan coba kembali.
```

DeepSeek tetap berjalan.

Jika DeepSeek gagal:

Gemini tetap ditampilkan.

Jika kedua AI gagal:

Expert System tetap berjalan.

Jangan membuat diagnosis gagal hanya karena AI error.

---

# 57. UI DESIGN

Gunakan:

- modern
- professional
- clean
- medical technology
- accessible
- responsive

Gunakan CSS murni.

Tidak menggunakan Tailwind.

Tidak menggunakan Bootstrap.

---

# 58. COLOR SYSTEM

Gunakan CSS variables:

```css
:root {
    --primary: ...;
    --primary-hover: ...;
    --background: ...;
    --surface: ...;
    --surface-secondary: ...;
    --text: ...;
    --text-secondary: ...;
    --border: ...;
    --success: ...;
    --warning: ...;
    --danger: ...;
}
```

Sediakan:

```text
Light Mode
Dark Mode
```

---

# 59. COMPONENT SYSTEM

Buat reusable components:

```text
Navbar
Sidebar
Button
Input
Textarea
Select
Card
Modal
Toast
Badge
Table
Tabs
Progress Bar
Loading
Empty State
Pagination
Dropdown
Tooltip
AI Card
Disease Card
Symptom Card
```

---

# 60. RESPONSIVE

Desktop:

```text
Sidebar | Content
```

Tablet:

Sidebar collapsible.

Mobile:

```text
Top Bar
Content
Bottom Navigation
```

Pastikan:

- form nyaman digunakan
- card tidak overflow
- table dapat scroll
- modal responsive
- AI chat nyaman di mobile

---

# 61. TOAST

Jangan gunakan:

```javascript
alert()
```

Gunakan toast.

Contoh:

```text
✓ Diagnosis berhasil disimpan.

✓ Gemini analysis selesai.

✓ DeepSeek analysis selesai.

⚠ Gemini sedang tidak tersedia.
```

---

# 62. LOADING STATE

Setiap asynchronous process harus memiliki loading.

Contoh:

```text
Loading symptoms...

Running expert system...

Calculating results...

Gemini is analyzing...

DeepSeek is analyzing...

Saving diagnosis...
```

---

# 63. EMPTY STATE

Contoh:

```text
Belum ada riwayat diagnosis.

[Start Diagnosis]
```

atau:

```text
Belum ada percakapan.

[Start New Chat]
```

---

# 64. PWA

Buat:

```text
manifest.json
service-worker.js
```

PWA harus:

- installable
- responsive
- app icon
- splash
- cache static files
- offline shell

Tetapi:

```text
Supabase
Gemini
DeepSeek
```

membutuhkan internet.

---

# 65. SERVICE WORKER

Cache:

```text
HTML
CSS
JS
icons
static assets
```

Jangan cache secara agresif:

```text
private user data
AI responses
diagnosis data
Supabase API response
```

---

# 66. DOCUMENTATION / README

Ini requirement sangat penting.

Project harus mempunyai:

```text
README.md
```

dan:

```text
Documentation Pages
```

README harus dijadikan bagian dari aplikasi.

---

# 67. DOCUMENTATION MENU

Sidebar:

```text
Documentation

Overview
Application Flow
Expert System
Dataset
Database
Gemini AI
DeepSeek AI
AI Comparison
Authentication
Multi Device
Security
PWA
Architecture
```

---

# 68. DOCUMENTATION HOME

Buat:

```text
/docs/index.html
```

Tampilkan:

```text
Sistem Pakar Diagnosis Penyakit

Overview

Application Flow

Expert System

Dataset

Database

Gemini AI

DeepSeek AI

Security

PWA
```

Gunakan card.

---

# 69. DOCUMENTATION HARUS MEMILIKI UI YANG SAMA

Documentation harus menggunakan:

**design system yang sama dengan aplikasi.**

Gunakan:

- sidebar yang sama
- navbar yang sama
- button yang sama
- card yang sama
- modal yang sama
- input yang sama
- table yang sama
- typography yang sama
- dark mode yang sama
- responsive layout yang sama

Jangan membuat documentation terlihat seperti website berbeda.

---

# 70. FORM DOCUMENTATION

Jika documentation menjelaskan form:

**gunakan form component yang sama dengan aplikasi.**

Contoh Login:

```text
Email
[_____________________]

Password
[_____________________]

[ Login ]

Forgot Password?
```

Register:

```text
Full Name
[_____________________]

Email
[_____________________]

Password
[_____________________]

Confirm Password
[_____________________]

[ Create Account ]
```

Diagnosis:

```text
Age
[____]

Gender
[____]

Weight
[____]

Height
[____]
```

Symptom selection:

```text
Search Symptoms

[ Fever ]
[ Cough ]
[ Fatigue ]

[ Analyze Symptoms ]
```

Jangan membuat form documentation dengan CSS atau struktur berbeda.

---

# 71. DOCUMENTATION FORM HARUS DEMO MODE

Form di documentation tidak boleh melakukan operasi nyata.

Gunakan:

```html
data-demo="true"
```

atau mekanisme demo mode.

Demo form tidak boleh:

- membuat account
- menyimpan diagnosis
- mengirim AI request
- menghapus data
- memanggil API

---

# 72. DOCUMENTATION SEARCH

Tambahkan:

```text
Search documentation...
```

User dapat mencari:

```text
Expert System
Forward Chaining
Dataset
Supabase
Gemini
DeepSeek
RLS
Authentication
PWA
```

---

# 73. DOCUMENTATION TABLE OF CONTENTS

Setiap halaman dokumentasi panjang memiliki:

```text
On This Page

Overview
Architecture
Implementation
Example
Security
```

Gunakan smooth scrolling.

---

# 74. DOCUMENTATION CODE BLOCK

Gunakan:

```text
┌────────────────────────────────────┐
│ JavaScript                  Copy   │
├────────────────────────────────────┤
│ const result = analyzeSymptoms();  │
└────────────────────────────────────┘
```

Copy button menggunakan JavaScript.

Setelah copy:

```text
Code copied
```

---

# 75. DOCUMENTATION EXPERT SYSTEM

Jelaskan:

```text
User Symptoms
↓
Facts
↓
Forward Chaining
↓
Rules
↓
Weight Calculation
↓
Disease Ranking
↓
Result
```

Tampilkan contoh.

---

# 76. DOCUMENTATION DATASET

Jelaskan:

- sumber Kaggle
- nama dataset
- struktur dataset
- preprocessing
- cleaning
- normalization
- mapping
- import
- validation

Jangan mengarang jumlah record.

Gunakan jumlah sebenarnya dari database setelah import.

---

# 77. DOCUMENTATION DATABASE

Jelaskan:

```text
profiles
diseases
symptoms
disease_symptoms
rules
rule_conditions
diagnosis_history
diagnosis_symptoms
ai_conversations
ai_messages
user_preferences
```

Tampilkan:

- column
- type
- PK
- FK
- description

---

# 78. DOCUMENTATION ERD

Buat ERD menggunakan HTML/CSS.

Contoh:

```text
profiles
   │
   ├── diagnosis_history
   │        │
   │        └── diagnosis_symptoms
   │
   └── ai_conversations
             │
             └── ai_messages


diseases
   │
   └── disease_symptoms
             │
             └── symptoms
```

ERD harus mengikuti database sebenarnya.

---

# 79. DOCUMENTATION GEMINI

Jelaskan:

```text
Frontend
 ↓
Supabase Edge Function
 ↓
Gemini API
 ↓
Response
 ↓
Frontend
 ↓
Supabase History
```

API key tidak boleh ditampilkan.

---

# 80. DOCUMENTATION DEEPSEEK

Jelaskan:

```text
Frontend
 ↓
Supabase Edge Function
 ↓
DeepSeek API
 ↓
Response
 ↓
Frontend
 ↓
Supabase History
```

API key tidak boleh ditampilkan.

---

# 81. DOCUMENTATION MULTI DEVICE

Jelaskan:

```text
Laptop
   \
    \
     Supabase Realtime
    /
   /
Phone
```

Conversation dan history disinkronisasi.

---

# 82. DOCUMENTATION SECURITY

Jelaskan:

- Authentication
- RLS
- Edge Functions
- Secret Management
- XSS
- Input Validation
- Authorization
- User Isolation

---

# 83. DOCUMENTATION PWA

Jelaskan:

- manifest
- service worker
- cache
- installation
- offline shell
- limitations

---

# 84. README.MD

README repository harus tetap ada.

Isi minimal:

```text
# Sistem Pakar Diagnosis Penyakit

## Overview

## Features

## Technology Stack

## Dataset

## Expert System

## Forward Chaining

## Knowledge Base

## Gemini AI

## DeepSeek AI

## Supabase

## Authentication

## Database

## RLS

## Multi User

## Multi Device

## Realtime

## PWA

## Installation

## Configuration

## Deployment

## Project Structure

## Security

## Troubleshooting

## Disclaimer
```

README.md dan documentation pages harus konsisten.

---

# 85. SOURCE OF TRUTH

Jangan menduplikasi UI secara manual jika dapat dihindari.

Buat reusable components.

Contoh:

```text
/components/

navbar.js
sidebar.js
button.js
input.js
modal.js
toast.js
symptom-card.js
disease-card.js
ai-card.js
```

Application dan documentation menggunakan component yang sama.

---

# 86. PROJECT STRUCTURE

Gunakan struktur:

```text
/
│
├── index.html
├── login.html
├── register.html
├── dashboard.html
├── diagnosis.html
├── symptoms.html
├── diseases.html
├── assistant.html
├── history.html
├── profile.html
├── settings.html
│
├── docs/
│   ├── index.html
│   ├── overview.html
│   ├── application-flow.html
│   ├── expert-system.html
│   ├── dataset.html
│   ├── database.html
│   ├── gemini.html
│   ├── deepseek.html
│   ├── ai-comparison.html
│   ├── authentication.html
│   ├── multi-device.html
│   ├── security.html
│   ├── pwa.html
│   └── architecture.html
│
├── css/
│   ├── style.css
│   ├── components.css
│   ├── responsive.css
│   └── documentation.css
│
├── js/
│   ├── supabase.js
│   ├── auth.js
│   ├── dashboard.js
│   ├── diagnosis.js
│   ├── expert-system.js
│   ├── symptoms.js
│   ├── diseases.js
│   ├── ai-assistant.js
│   ├── history.js
│   ├── profile.js
│   ├── settings.js
│   ├── documentation.js
│   └── ui.js
│
├── components/
│   ├── navbar.js
│   ├── sidebar.js
│   ├── button.js
│   ├── input.js
│   ├── modal.js
│   ├── toast.js
│   ├── symptom-card.js
│   ├── disease-card.js
│   └── ai-card.js
│
├── pwa/
│   ├── manifest.json
│   └── service-worker.js
│
├── supabase/
│   ├── migrations/
│   └── functions/
│       ├── gemini-chat/
│       └── deepseek-chat/
│
├── README.md
└── .gitignore
```

---

# 87. ENVIRONMENT VARIABLES

Frontend hanya boleh menggunakan:

```text
SUPABASE_URL
SUPABASE_ANON_KEY
```

Untuk AI:

```text
GEMINI_API_KEY
DEEPSEEK_API_KEY
```

harus berada di server-side Edge Function secret.

Jangan memasukkan AI secret ke frontend.

---

# 88. GITIGNORE

Pastikan:

```text
.env
.env.local
.env.production
*.secret
```

tidak masuk Git.

---

# 89. NO GOOGLE SEARCH

Jangan membuat:

```javascript
window.open(...)
```

Jangan membuat:

```text
Google Search
```

Jangan melakukan:

```text
Google scraping
```

Aplikasi hanya menggunakan:

```text
Expert System
Gemini
DeepSeek
```

sebagai sumber analisis.

---

# 90. AI COMPARISON FINAL FLOW

```text
USER
 ↓
SELECT SYMPTOMS
 ↓
EXPERT SYSTEM
 ↓
RESULT
 ↓
      ┌───────────────┐
      │ AI ANALYSIS   │
      └───────┬───────┘
              │
       ┌──────┴──────┐
       ↓             ↓
    GEMINI        DEEPSEEK
       ↓             ↓
    RESULT          RESULT
       │             │
       └──────┬──────┘
              ↓
         COMPARISON
              ↓
          SAVE HISTORY
```

---

# 91. MEDICAL SAFETY

Aplikasi bukan dokter.

Jangan menggunakan kalimat:

```text
Anda pasti terkena penyakit X.
```

Gunakan:

```text
Sistem menunjukkan kemungkinan penyakit X berdasarkan gejala yang dipilih.
```

AI harus mengatakan:

```text
Informasi ini bersifat edukatif dan tidak menggantikan diagnosis profesional.
```

Jika kondisi terlihat darurat:

```text
Segera cari bantuan medis profesional.
```

---

# 92. NO FAKE DATA

Jangan membuat:

- fake disease
- fake symptoms
- fake diagnosis
- fake dataset statistics
- fake API response

Untuk testing, gunakan mock data yang secara eksplisit diberi label:

```text
DEMO / TEST ONLY
```

Production menggunakan data Supabase sebenarnya.

---

# 93. NO PLACEHOLDER

Jangan meninggalkan:

```text
TODO
Coming Soon
Lorem Ipsum
Sample Text
Fake API
Dummy Result
```

pada fitur production.

---

# 94. PERFORMANCE

Optimalkan:

- lazy loading
- pagination
- caching static data
- debounced search
- batched Supabase queries
- minimal API calls
- limited AI context

Jangan load seluruh dataset setiap kali halaman dibuka.

---

# 95. ACCESSIBILITY

Gunakan:

- semantic HTML
- label pada form
- keyboard navigation
- focus state
- aria-label jika diperlukan
- contrast yang cukup
- readable typography

---

# 96. TESTING

Test minimal:

### Authentication

- Register
- Login
- Logout
- Forgot password

### Expert System

- symptom selection
- rule matching
- score calculation
- ranking

### AI

- Gemini
- DeepSeek
- Both
- error handling

### Database

- CRUD
- RLS
- relationships

### Realtime

- multi-device

### PWA

- installation
- offline shell

### UI

- desktop
- tablet
- mobile
- dark mode
- light mode

### Documentation

- navigation
- search
- code copy
- form preview
- responsive

---

# 97. FINAL AUDIT

Setelah seluruh aplikasi dibuat, lakukan audit penuh.

Periksa:

```text
[ ] Authentication
[ ] Supabase connection
[ ] RLS
[ ] Database schema
[ ] Dataset
[ ] Knowledge Base
[ ] Rules
[ ] Forward Chaining
[ ] Weight calculation
[ ] Diagnosis
[ ] Diagnosis history
[ ] Gemini
[ ] DeepSeek
[ ] Both AI
[ ] AI history
[ ] Multi-user
[ ] Multi-device
[ ] Realtime
[ ] Admin
[ ] Dataset import
[ ] PWA
[ ] Responsive
[ ] Dark mode
[ ] Documentation
[ ] README.md
[ ] Security
[ ] Error handling
[ ] Loading state
[ ] Empty state
```

---

# 98. HASIL AKHIR YANG DIHARAPKAN

Aplikasi harus dapat melakukan:

```text
REGISTER
     ↓
LOGIN
     ↓
DASHBOARD
     ↓
DIAGNOSIS
     ↓
PROFILE
     ↓
SYMPTOMS
     ↓
EXPERT SYSTEM
     ↓
FORWARD CHAINING
     ↓
RESULT
     ↓
GEMINI
     +
DEEPSEEK
     ↓
AI ANALYSIS
     ↓
AI CHAT
     ↓
HISTORY
     ↓
SUPABASE
     ↓
REALTIME
     ↓
MULTI DEVICE
```

Selain itu:

```text
APPLICATION
     +
README.md
     +
DOCUMENTATION PAGES
```

harus menggunakan design system yang sama.

---

# 99. PRINSIP PALING PENTING

Jangan hanya membuat UI.

Jangan hanya membuat database.

Jangan hanya membuat chatbot.

Jangan hanya membuat machine learning.

Bangun **Sistem Pakar yang benar-benar memiliki:**

```text
Knowledge Base
+
Facts
+
Rules
+
Inference Engine
+
Forward Chaining
+
Weighted / Confidence Calculation
+
Diagnosis Result
```

Kemudian tambahkan:

```text
Gemini AI
+
DeepSeek AI
```

sebagai AI assistant.

Supabase menjadi:

```text
Authentication
+
Database
+
Realtime
+
Edge Functions
```

Dan dokumentasi menjadi bagian dari aplikasi:

```text
README.md
+
Documentation Pages
```

Semua harus benar-benar terhubung dan functional.

---

# 100. INSTRUKSI TERAKHIR UNTUK CODING AGENT

Jangan berhenti pada pembuatan file.

Kerjakan project sampai functional.

Setelah membuat setiap feature:

1. Periksa source code.
2. Periksa dependency.
3. Periksa database query.
4. Periksa RLS.
5. Periksa authentication.
6. Periksa API integration.
7. Periksa error handling.
8. Periksa responsive UI.
9. Periksa documentation.
10. Perbaiki error.

Jika menemukan masalah pada implementasi, perbaiki langsung.

Jangan menghapus feature hanya karena sulit.

Jangan mengganti requirement dengan alternatif yang lebih sederhana tanpa alasan teknis yang kuat.

Jika ada bagian yang membutuhkan konfigurasi user seperti:

```text
SUPABASE_URL
SUPABASE_ANON_KEY
GEMINI_API_KEY
DEEPSEEK_API_KEY
```

buat file:

```text
.env.example
```

dan dokumentasikan cara mengisinya.

Jangan pernah memasukkan secret asli ke source code.

---

# DEFINITION OF DONE

Project dianggap selesai hanya jika:

```text
✓ User dapat register
✓ User dapat login
✓ User dapat logout
✓ User dapat memilih gejala
✓ Gejala berasal dari Supabase
✓ Dataset Kaggle sudah diolah
✓ Knowledge Base tersedia
✓ Rule tersedia
✓ Forward Chaining berjalan
✓ Confidence calculation berjalan
✓ Diagnosis menghasilkan ranking
✓ Diagnosis dapat disimpan
✓ Gemini dapat menganalisis
✓ DeepSeek dapat menganalisis
✓ Both mode berjalan
✓ AI conversation tersimpan
✓ Diagnosis history tersimpan
✓ Multi-user berjalan
✓ Multi-device berjalan
✓ Realtime berjalan
✓ Admin panel berjalan
✓ RLS aktif
✓ API key aman
✓ PWA berjalan
✓ Mobile responsive
✓ Dark/light mode berjalan
✓ Documentation tersedia
✓ README.md tersedia
✓ Documentation menggunakan UI yang sama
✓ Form documentation menggunakan component yang sama
✓ Tidak ada Google Search
✓ Tidak ada window.open
✓ Tidak ada frontend framework
✓ Tidak ada Python/Flask
✓ Tidak ada API secret di frontend
✓ Tidak ada fake production data
✓ Tidak ada placeholder production
✓ README sesuai implementasi
✓ Documentation sesuai implementasi
```

Buat aplikasi dengan standar production-quality dan struktur kode yang bersih, modular, maintainable, aman, dan mudah dikembangkan.