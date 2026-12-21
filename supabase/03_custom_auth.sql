-- ============================================================================
-- MIGRATION 03 — AUTENTIKASI MANDIRI (TANPA SUPABASE AUTH)
-- ============================================================================
-- Jalankan SETELAH 01_schema.sql (dan 02_seed_dataset.sql).
--   Supabase Dashboard -> SQL Editor -> New query -> paste -> RUN
--
-- Yang dilakukan file ini:
--   1. Mengubah tabel public.profiles menjadi public.users dan menambah kolom
--      username, password_hash, is_active, last_login.
--   2. Memindahkan hash password pengguna lama dari auth.users (bcrypt) agar
--      akun yang sudah ada tetap bisa masuk tanpa reset password.
--   3. Memindahkan seluruh foreign key dari auth.users ke public.users.
--   4. Membuat tabel auth_sessions (sesi login), password_resets (token reset),
--      dan user_activity_logs (log aktivitas pengguna).
--   5. Membuat trigger NOTIFY untuk sinkronisasi realtime via SSE.
--
-- Aman dijalankan berulang (idempotent) dan tidak menghapus data pengguna.
-- ============================================================================

set check_function_bodies = off;

create extension if not exists pgcrypto with schema extensions;

-- ============================================================================
-- 1. TABEL USERS
-- ============================================================================

do $$
begin
  if to_regclass('public.profiles') is not null and to_regclass('public.users') is null then
    alter table public.profiles rename to users;
  end if;
end $$;

create table if not exists public.users (
  id            uuid primary key default gen_random_uuid(),
  full_name     text,
  username      text,
  email         text,
  password_hash text not null default '',
  role          text not null default 'user' check (role in ('user', 'admin')),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_login    timestamptz
);

alter table public.users add column if not exists username      text;
alter table public.users add column if not exists password_hash text not null default '';
alter table public.users add column if not exists is_active     boolean not null default true;
alter table public.users add column if not exists last_login    timestamptz;
alter table public.users alter column id set default gen_random_uuid();

-- Lepas ketergantungan pada Supabase Auth
do $$
declare
  rec record;
begin
  if to_regclass('public.users') is not null then
    for rec in
      select c.conname
      from pg_constraint c
      where c.conrelid = 'public.users'::regclass
        and c.contype = 'f'
        and c.confrelid = to_regclass('auth.users')
    loop
      execute format('alter table public.users drop constraint %I', rec.conname);
    end loop;
  end if;
end $$;

-- Backfill username dari email untuk pengguna lama
update public.users
set username = lower(regexp_replace(split_part(coalesce(email, ''), '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
where (username is null or btrim(username) = '');

update public.users
set username = 'user_' || substring(id::text, 1, 8)
where username is null or btrim(username) = '';

with ranked as (
  select id,
         username,
         row_number() over (partition by lower(username) order by created_at, id) as rn
  from public.users
)
update public.users u
set username = r.username || '_' || r.rn
from ranked r
where r.id = u.id
  and r.rn > 1;

-- Salin hash password (bcrypt) dari Supabase Auth bila tersedia
do $migrate$
begin
  if to_regclass('auth.users') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'auth' and table_name = 'users' and column_name = 'encrypted_password'
     ) then
    execute $sql$
      update public.users u
      set password_hash = a.encrypted_password
      from auth.users a
      where a.id = u.id
        and coalesce(a.encrypted_password, '') like '$2%'
        and (u.password_hash is null or u.password_hash = '')
    $sql$;
  end if;
end
$migrate$;

update public.users set password_hash = '!' where password_hash is null or password_hash = '';
alter table public.users alter column password_hash set not null;

create unique index if not exists uq_users_username on public.users (lower(username));
create unique index if not exists uq_users_email    on public.users (lower(email)) where email is not null;
create index        if not exists idx_users_created  on public.users (created_at desc);

-- ============================================================================
-- 2. FOREIGN KEY KE public.users
-- ============================================================================

do $$
declare
  rec      record;
  tbl      text;
  tbls     text[] := array['user_preferences', 'diagnosis_history', 'ai_conversations', 'ai_messages', 'ai_usage_logs', 'dataset_imports'];
  nullify  text[] := array['ai_usage_logs', 'dataset_imports'];
begin
  foreach tbl in array tbls loop
    if to_regclass('public.' || tbl) is null then
      continue;
    end if;

    for rec in
      select c.conname
      from pg_constraint c
      where c.conrelid = format('public.%I', tbl)::regclass
        and c.contype = 'f'
        and c.confrelid = to_regclass('auth.users')
    loop
      execute format('alter table public.%I drop constraint %I', tbl, rec.conname);
    end loop;

    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = tbl and column_name = 'user_id'
    ) then
      continue;
    end if;

    if not exists (
      select 1 from pg_constraint c
      where c.conrelid = format('public.%I', tbl)::regclass
        and c.contype = 'f'
        and c.confrelid = 'public.users'::regclass
    ) then
      if tbl = any (nullify) then
        execute format(
          'alter table public.%I add constraint %I foreign key (user_id) references public.users(id) on delete set null',
          tbl, tbl || '_user_id_fkey'
        );
      else
        execute format(
          'alter table public.%I add constraint %I foreign key (user_id) references public.users(id) on delete cascade',
          tbl, tbl || '_user_id_fkey'
        );
      end if;
    end if;
  end loop;
end $$;

-- Hapus objek Supabase Auth yang sudah tidak dipakai
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop trigger if exists trg_protect_profile_fields on public.users;
drop function if exists public.protect_profile_fields();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid() and u.role = 'admin' and u.is_active
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- Akses langsung ke tabel users ditutup total untuk anon/authenticated.
-- Backend terhubung sebagai pemilik tabel (bypass RLS) dan menegakkan RBAC.
do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'users'
  loop
    execute format('drop policy %I on public.users', pol.policyname);
  end loop;
  execute 'create policy "users_deny_direct_access" on public.users for all using (false) with check (false)';
end $$;

revoke all on public.users from anon, authenticated;

-- ============================================================================
-- 3. SESI LOGIN
-- ============================================================================

create table if not exists public.auth_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  token_hash   text not null unique,
  csrf_token   text not null,
  ip_address   text,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz
);

create index if not exists idx_auth_sessions_user    on public.auth_sessions (user_id, created_at desc);
create index if not exists idx_auth_sessions_expires on public.auth_sessions (expires_at);

-- ============================================================================
-- 4. RESET PASSWORD
-- ============================================================================

create table if not exists public.password_resets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  token_hash   text not null unique,
  requested_ip text,
  expires_at   timestamptz not null,
  used_at      timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists idx_password_resets_user on public.password_resets (user_id, created_at desc);

-- ============================================================================
-- 5. LOG AKTIVITAS PENGGUNA
-- ============================================================================

create table if not exists public.user_activity_logs (
  id                   bigserial primary key,
  user_id              uuid references public.users(id) on delete cascade,
  activity_type        text not null,
  activity_description text,
  ip_address           text,
  user_agent           text,
  page_url             text,
  metadata             jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now()
);

create index if not exists idx_activity_user_time on public.user_activity_logs (user_id, created_at desc);
create index if not exists idx_activity_type_time on public.user_activity_logs (activity_type, created_at desc);
create index if not exists idx_activity_created   on public.user_activity_logs (created_at desc);

alter table public.auth_sessions      enable row level security;
alter table public.password_resets    enable row level security;
alter table public.user_activity_logs enable row level security;

revoke all on public.auth_sessions, public.password_resets, public.user_activity_logs from anon, authenticated;
grant all on public.auth_sessions, public.password_resets, public.user_activity_logs to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ============================================================================
-- 6. TRIGGER NOTIFY — SINKRONISASI REALTIME (SSE)
-- ============================================================================

create or replace function public.notify_Aplikasi Kesehatan_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  payload jsonb;
begin
  if tg_op = 'DELETE' then
    payload := jsonb_build_object('table', tg_table_name, 'op', 'DELETE', 'id', old.id, 'user_id', old.user_id);
  else
    payload := jsonb_build_object('table', tg_table_name, 'op', tg_op, 'id', new.id, 'user_id', new.user_id);
  end if;
  perform pg_notify('Aplikasi Kesehatan_events', payload::text);
  return null;
end $$;

do $$
declare
  tbl text;
  tbls text[] := array['ai_messages', 'ai_conversations', 'diagnosis_history'];
begin
  foreach tbl in array tbls loop
    if to_regclass('public.' || tbl) is null then
      continue;
    end if;
    execute format('drop trigger if exists trg_%s_notify on public.%I', tbl, tbl);
    execute format(
      'create trigger trg_%s_notify after insert or update or delete on public.%I for each row execute function public.notify_Aplikasi Kesehatan_change()',
      tbl, tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 7. VERIFIKASI
-- ============================================================================

select
  (select count(*) from public.users)                                              as total_users,
  (select count(*) from public.users where password_hash like '$2%')               as users_with_bcrypt_hash,
  (select count(*) from public.users where password_hash in ('', '!'))             as users_need_password_reset,
  (select count(*) from public.users where role = 'admin')                         as total_admin;
