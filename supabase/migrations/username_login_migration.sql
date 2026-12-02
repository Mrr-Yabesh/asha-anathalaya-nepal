-- ASHA ANATHALAYA NEPAL — incremental migration for username/password login
-- SAFE TO RUN ON THE EXISTING PROJECT. Does not drop existing tables or records.
-- Run only after reviewing the current schema and taking a Supabase backup.

begin;

-- Additional admin profile fields used by the website.
alter table public.profiles
  add column if not exists title text,
  add column if not exists contact_phone text,
  add column if not exists contact_email text,
  add column if not exists photo_url text,
  add column if not exists intro text;

-- Private username-to-Auth mapping. The browser must never read this table.
create table if not exists public.username_accounts (
  username text primary key,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_accounts_username_format
    check (username = lower(username) and username ~ '^[a-z0-9][a-z0-9._-]{2,31}$')
);

alter table public.username_accounts enable row level security;
revoke all on table public.username_accounts from anon, authenticated;
-- No RLS policies are intentionally created. Only trusted service-role Edge Functions
-- may access this table. The service-role key must never be put in GitHub/frontend.

commit;

-- IMPORTANT: Do not insert a username mapping by hand until the existing Admin Auth
-- user UUID has been verified. Use the protected Edge Function's one-time bootstrap
-- action after deploying it and setting BOOTSTRAP_ADMIN_UID in Edge Function secrets.
