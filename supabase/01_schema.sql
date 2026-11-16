-- ============================================================================
-- SISTEM PAKAR DIAGNOSIS PENYAKIT — SKEMA DATABASE SUPABASE
-- ============================================================================
-- CARA PAKAI:
--   1. Buka Supabase Dashboard -> SQL Editor -> New query
--   2. Copy SELURUH isi file ini, paste, lalu klik RUN
--   3. Lanjutkan dengan file 02_seed_dataset.sql (data penyakit & gejala)
--
-- Isi file ini:
--   - Tabel: profiles, user_preferences, diseases, symptoms, disease_symptoms,
--     rules, rule_conditions, diagnosis_history, diagnosis_symptoms,
--     ai_conversations, ai_messages, ai_usage_logs, dataset_imports
--   - Row Level Security (RLS) untuk isolasi data antar user
--   - Trigger otomatis saat user baru mendaftar (profil + preferensi)
--   - Realtime untuk sinkronisasi multi-device (chat & riwayat diagnosis)
-- ============================================================================

-- ============================================================================
-- 0. KONFIGURASI (OPSIONAL — BOLEH DIBIARKAN)
-- ============================================================================
-- Isi email admin khusus di antara tanda kutip jika ingin menunjuk admin
-- secara pasti, contoh: 'emailkamu@gmail.com'
-- Jika dibiarkan kosong '', maka USER PERTAMA yang mendaftar otomatis
-- menjadi admin (disarankan: langsung daftar setelah setup selesai).
drop table if exists public._setup_config;
create table public._setup_config as
  select ''::text as admin_email;
-- ^ GANTI '' MENJADI 'emailkamu@gmail.com' BILA PERLU

-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
create extension if not exists pgcrypto with schema extensions;

-- Fungsi bantu dibuat sebelum tabelnya (bootstrap), jadi validasi body fungsi
-- SQL dimatikan agar seluruh skrip dapat dijalankan sekali jalan dari nol.
set check_function_bodies = off;

-- ============================================================================
-- 2. FUNGSI BANTU
-- ============================================================================

-- 2a. Auto update kolom updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- 2b. Cek apakah user yang sedang login adalah admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- 2c. Trigger pendaftaran user baru: buat profil + preferensi default
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_email text;
  v_role text;
begin
  select coalesce(admin_email, '') into v_admin_email from public._setup_config limit 1;

  if v_admin_email <> '' then
    -- Admin ditentukan oleh email yang dikonfigurasi
    v_role := case when lower(coalesce(new.email, '')) = lower(v_admin_email) then 'admin' else 'user' end;
  else
    -- Fallback: user pertama yang mendaftar otomatis menjadi admin
    v_role := case when not exists (select 1 from public.profiles where role = 'admin') then 'admin' else 'user' end;
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1)),
    v_role
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2d. Lindungi kolom sensitif profil (role/email tidak bisa diubah user biasa)
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() is null = dipanggil oleh service_role / sistem -> izinkan
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Tidak diizinkan mengubah role pengguna';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Email hanya dapat diubah melalui pengaturan akun';
    end if;
  end if;
  return new;
end $$;

-- ============================================================================
-- 3. TABEL UTAMA
-- ============================================================================

-- 3a. Profil user (terhubung ke Supabase Auth)
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'user' check (role in ('user', 'admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 3b. Preferensi user (tema, provider AI default)
create table if not exists public.user_preferences (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  theme            text not null default 'system' check (theme in ('light', 'dark', 'system')),
  default_provider text not null default 'both' check (default_provider in ('gemini', 'deepseek', 'both')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- 3c. Penyakit (knowledge base)
create table if not exists public.diseases (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  description   text,
  category      text,
  prevention    text,
  profile_stats jsonb not null default '{}'::jsonb,  -- statistik profil pasien dari dataset
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 3d. Gejala
create table if not exists public.symptoms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  name_local  text,             -- nama tampilan Bahasa Indonesia
  description text,
  category    text,
  icon        text,             -- emoji untuk kartu gejala
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 3e. Relasi penyakit <-> gejala (bobot = probabilitas gejala pada penyakit)
create table if not exists public.disease_symptoms (
  id         uuid primary key default gen_random_uuid(),
  disease_id uuid not null references public.diseases(id) on delete cascade,
  symptom_id uuid not null references public.symptoms(id) on delete cascade,
  weight     numeric(5, 4) not null default 1 check (weight >= 0 and weight <= 1),
  created_at timestamptz not null default now(),
  unique (disease_id, symptom_id)
);

-- 3f. Rule sistem pakar (satu rule per pola penyakit)
create table if not exists public.rules (
  id         uuid primary key default gen_random_uuid(),
  disease_id uuid not null references public.diseases(id) on delete cascade,
  rule_name  text not null,
  priority   integer not null default 100,
  created_at timestamptz not null default now(),
  unique (disease_id, rule_name)
);

-- 3g. Kondisi rule (gejala yang dibutuhkan)
create table if not exists public.rule_conditions (
  id         uuid primary key default gen_random_uuid(),
  rule_id    uuid not null references public.rules(id) on delete cascade,
  symptom_id uuid not null references public.symptoms(id) on delete cascade,
  operator   text not null default '=' check (operator in ('=', '>=', '>')),
  weight     numeric(5, 4) not null default 1 check (weight >= 0 and weight <= 1),
  unique (rule_id, symptom_id)
);

-- 3h. Riwayat diagnosis (milik user)
create table if not exists public.diagnosis_history (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  created_at           timestamptz not null default now(),
  result               text,                                  -- nama penyakit top-1
  confidence           numeric(5, 2),                         -- confidence top-1 (0-100)
  expert_system_result jsonb not null default '{}'::jsonb,    -- hasil lengkap engine (ranking, matched, rule)
  patient_profile      jsonb not null default '{}'::jsonb,    -- umur, gender, dll dari wizard
  gemini_analysis      text,
  deepseek_analysis    text,
  notes                text
);

-- 3i. Gejala yang dipilih pada suatu diagnosis
create table if not exists public.diagnosis_symptoms (
  id           uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnosis_history(id) on delete cascade,
  symptom_id   uuid not null references public.symptoms(id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (diagnosis_id, symptom_id)
);

-- 3j. Percakapan AI
create table if not exists public.ai_conversations (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  title         text not null default 'Percakapan baru',
  provider      text not null default 'both' check (provider in ('gemini', 'deepseek', 'both')),
  diagnosis_id  uuid references public.diagnosis_history(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- 3k. Pesan dalam percakapan AI
create table if not exists public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  provider        text not null check (provider in ('gemini', 'deepseek', 'both')),
  role            text not null check (role in ('user', 'assistant', 'system')),
  content         text not null,
  model           text,
  created_at      timestamptz not null default now()
);

-- 3l. Log penggunaan API AI + error (diisi Edge Functions, dibaca admin)
create table if not exists public.ai_usage_logs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid references auth.users(id) on delete set null,
  provider          text not null check (provider in ('gemini', 'deepseek')),
  mode              text,                 -- analysis | chat | compare
  success           boolean not null default false,
  http_status       integer,
  error             text,
  model             text,
  prompt_tokens     integer,
  completion_tokens integer,
  total_tokens      integer,
  latency_ms        integer,
  created_at        timestamptz not null default now()
);

-- 3m. Log import dataset dari Admin Panel
create table if not exists public.dataset_imports (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid references auth.users(id) on delete set null,
  filename              text,
  rows_total            integer not null default 0,
  rows_valid            integer not null default 0,
  rows_invalid          integer not null default 0,
  diseases_upserted     integer not null default 0,
  symptoms_upserted     integer not null default 0,
  relationships_upserted integer not null default 0,
  errors                jsonb not null default '[]'::jsonb,
  created_at            timestamptz not null default now()
);

-- ============================================================================
-- 4. INDEX
-- ============================================================================
create index if not exists idx_diagnosis_history_user      on public.diagnosis_history (user_id, created_at desc);
create index if not exists idx_diagnosis_symptoms_diag     on public.diagnosis_symptoms (diagnosis_id);
create index if not exists idx_ai_conversations_user       on public.ai_conversations (user_id, updated_at desc);
create index if not exists idx_ai_messages_conversation    on public.ai_messages (conversation_id, created_at);
create index if not exists idx_ai_messages_user            on public.ai_messages (user_id, created_at desc);
create index if not exists idx_ai_usage_logs_user_time     on public.ai_usage_logs (user_id, created_at desc);
create index if not exists idx_ai_usage_logs_created       on public.ai_usage_logs (created_at desc);
create index if not exists idx_rule_conditions_rule        on public.rule_conditions (rule_id);
create index if not exists idx_disease_symptoms_disease    on public.disease_symptoms (disease_id);
create index if not exists idx_disease_symptoms_symptom    on public.disease_symptoms (symptom_id);

-- ============================================================================
-- 5. TRIGGER updated_at & proteksi profil
-- ============================================================================
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'user_preferences', 'diseases', 'symptoms', 'ai_conversations'] loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%I', t, t);
    execute format('create trigger trg_%s_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ============================================================================
-- 6. ROW LEVEL SECURITY
-- ============================================================================
alter table public.profiles           enable row level security;
alter table public.user_preferences   enable row level security;
alter table public.diseases           enable row level security;
alter table public.symptoms           enable row level security;
alter table public.disease_symptoms   enable row level security;
alter table public.rules              enable row level security;
alter table public.rule_conditions    enable row level security;
alter table public.diagnosis_history  enable row level security;
alter table public.diagnosis_symptoms enable row level security;
alter table public.ai_conversations   enable row level security;
alter table public.ai_messages        enable row level security;
alter table public.ai_usage_logs      enable row level security;
alter table public.dataset_imports    enable row level security;

-- 6a. profiles -------------------------------------------------------------
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- 6b. user_preferences ------------------------------------------------------
drop policy if exists "prefs_select_own" on public.user_preferences;
create policy "prefs_select_own" on public.user_preferences
  for select using (auth.uid() = user_id);

drop policy if exists "prefs_insert_own" on public.user_preferences;
create policy "prefs_insert_own" on public.user_preferences
  for insert with check (auth.uid() = user_id);

drop policy if exists "prefs_update_own" on public.user_preferences;
create policy "prefs_update_own" on public.user_preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 6c. Knowledge base: diseases, symptoms, relationships, rules ---------------
--     Baca: siapa saja (anon + authenticated). Tulis: admin saja.
drop policy if exists "diseases_read_all" on public.diseases;
create policy "diseases_read_all" on public.diseases for select using (true);

drop policy if exists "diseases_write_admin" on public.diseases;
create policy "diseases_write_admin" on public.diseases
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "symptoms_read_all" on public.symptoms;
create policy "symptoms_read_all" on public.symptoms for select using (true);

drop policy if exists "symptoms_write_admin" on public.symptoms;
create policy "symptoms_write_admin" on public.symptoms
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "disease_symptoms_read_all" on public.disease_symptoms;
create policy "disease_symptoms_read_all" on public.disease_symptoms for select using (true);

drop policy if exists "disease_symptoms_write_admin" on public.disease_symptoms;
create policy "disease_symptoms_write_admin" on public.disease_symptoms
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "rules_read_all" on public.rules;
create policy "rules_read_all" on public.rules for select using (true);

drop policy if exists "rules_write_admin" on public.rules;
create policy "rules_write_admin" on public.rules
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "rule_conditions_read_all" on public.rule_conditions;
create policy "rule_conditions_read_all" on public.rule_conditions for select using (true);

drop policy if exists "rule_conditions_write_admin" on public.rule_conditions;
create policy "rule_conditions_write_admin" on public.rule_conditions
  for all using (public.is_admin()) with check (public.is_admin());

-- 6d. diagnosis_history ------------------------------------------------------
drop policy if exists "diagnosis_select_own_or_admin" on public.diagnosis_history;
create policy "diagnosis_select_own_or_admin" on public.diagnosis_history
  for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "diagnosis_insert_own" on public.diagnosis_history;
create policy "diagnosis_insert_own" on public.diagnosis_history
  for insert with check (auth.uid() = user_id);

drop policy if exists "diagnosis_update_own" on public.diagnosis_history;
create policy "diagnosis_update_own" on public.diagnosis_history
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "diagnosis_delete_own" on public.diagnosis_history;
create policy "diagnosis_delete_own" on public.diagnosis_history
  for delete using (auth.uid() = user_id);

-- 6e. diagnosis_symptoms (akses lewat kepemilikan diagnosis) -----------------
drop policy if exists "diagnosis_symptoms_select_own_or_admin" on public.diagnosis_symptoms;
create policy "diagnosis_symptoms_select_own_or_admin" on public.diagnosis_symptoms
  for select using (
    exists (
      select 1 from public.diagnosis_history h
      where h.id = diagnosis_id and (h.user_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "diagnosis_symptoms_insert_own" on public.diagnosis_symptoms;
create policy "diagnosis_symptoms_insert_own" on public.diagnosis_symptoms
  for insert with check (
    exists (
      select 1 from public.diagnosis_history h
      where h.id = diagnosis_id and h.user_id = auth.uid()
    )
  );

drop policy if exists "diagnosis_symptoms_delete_own" on public.diagnosis_symptoms;
create policy "diagnosis_symptoms_delete_own" on public.diagnosis_symptoms
  for delete using (
    exists (
      select 1 from public.diagnosis_history h
      where h.id = diagnosis_id and h.user_id = auth.uid()
    )
  );

-- 6f. ai_conversations -------------------------------------------------------
drop policy if exists "conversations_select_own" on public.ai_conversations;
create policy "conversations_select_own" on public.ai_conversations
  for select using (auth.uid() = user_id);

drop policy if exists "conversations_insert_own" on public.ai_conversations;
create policy "conversations_insert_own" on public.ai_conversations
  for insert with check (auth.uid() = user_id);

drop policy if exists "conversations_update_own" on public.ai_conversations;
create policy "conversations_update_own" on public.ai_conversations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "conversations_delete_own" on public.ai_conversations;
create policy "conversations_delete_own" on public.ai_conversations
  for delete using (auth.uid() = user_id);

-- 6g. ai_messages ------------------------------------------------------------
drop policy if exists "messages_select_own" on public.ai_messages;
create policy "messages_select_own" on public.ai_messages
  for select using (auth.uid() = user_id);

drop policy if exists "messages_insert_own" on public.ai_messages;
create policy "messages_insert_own" on public.ai_messages
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "messages_update_own" on public.ai_messages;
create policy "messages_update_own" on public.ai_messages
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "messages_delete_own" on public.ai_messages;
create policy "messages_delete_own" on public.ai_messages
  for delete using (auth.uid() = user_id);

-- 6h. ai_usage_logs (hanya admin yang bisa baca; tulis hanya service_role) ---
drop policy if exists "usage_logs_select_admin" on public.ai_usage_logs;
create policy "usage_logs_select_admin" on public.ai_usage_logs
  for select using (public.is_admin());

-- 6i. dataset_imports (hanya admin) ------------------------------------------
drop policy if exists "dataset_imports_admin" on public.dataset_imports;
create policy "dataset_imports_admin" on public.dataset_imports
  for all using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- 7. GRANTS
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

-- Knowledge base: boleh dibaca publik
grant select on table public.diseases, public.symptoms, public.disease_symptoms,
                     public.rules, public.rule_conditions
  to anon, authenticated;

-- Tabel lain: akses penuh untuk authenticated (dibatasi RLS)
grant select, insert, update, delete on table public.profiles,
                                             public.user_preferences,
                                             public.diagnosis_history,
                                             public.diagnosis_symptoms,
                                             public.ai_conversations,
                                             public.ai_messages
  to authenticated;

grant select on table public.ai_usage_logs, public.dataset_imports to authenticated;
grant insert, update, delete on table public.ai_usage_logs, public.dataset_imports to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- ============================================================================
-- 8. REALTIME (sinkronisasi multi-device)
-- ============================================================================
alter table public.ai_messages        replica identity full;
alter table public.ai_conversations   replica identity full;
alter table public.diagnosis_history  replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ai_messages') then
    alter publication supabase_realtime add table public.ai_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ai_conversations') then
    alter publication supabase_realtime add table public.ai_conversations;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'diagnosis_history') then
    alter publication supabase_realtime add table public.diagnosis_history;
  end if;
end $$;

-- ============================================================================
-- SELESAI. Lanjut ke 02_seed_dataset.sql
-- ============================================================================
