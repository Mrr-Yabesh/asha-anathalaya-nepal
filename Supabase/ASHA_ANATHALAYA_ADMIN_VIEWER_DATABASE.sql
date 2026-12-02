-- ASHA ANATHALAYA NEPAL — SECURE DATABASE SETUP
-- Permission model:
--   admin  = full management access
--   viewer = read-only access to records and private files
--
-- Run in Supabase Dashboard -> SQL Editor -> New query.
-- This is the initial setup for a NEW / EMPTY project.
-- Do not put any Supabase secret key in this file or in frontend code.

begin;

create extension if not exists pgcrypto;

-- 1) PROFILES / ROLES
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null,
    role text not null default 'viewer'
        check (role in ('admin', 'viewer')),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Role helpers. SECURITY DEFINER avoids profiles RLS recursion.
create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select p.role
    from public.profiles as p
    where p.id = (select auth.uid())
      and p.is_active = true
    limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(public.current_app_role() = 'admin', false);
$$;

create or replace function public.is_active_app_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(public.current_app_role() in ('admin', 'viewer'), false);
$$;

revoke all on function public.current_app_role() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.is_active_app_user() from public;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_app_user() to authenticated;

-- 2) CLASSES
create table if not exists public.classes (
    id uuid primary key default gen_random_uuid(),
    class_name text not null unique,
    sort_order integer not null default 0,
    is_active boolean not null default true,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 3) BIOLOGICAL / HOUSEHOLD FAMILIES
create table if not exists public.household_families (
    id uuid primary key default gen_random_uuid(),
    family_code text unique,
    family_name text not null,
    address text,
    district text,
    municipality text,
    ward_no text,
    contact_person text,
    contact_phone text,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 4) INSTITUTIONAL FAMILY GROUPS
create table if not exists public.family_groups (
    id uuid primary key default gen_random_uuid(),
    group_name text not null unique,
    group_code text unique,
    house_parent_or_incharge text,
    contact_phone text,
    notes text,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 5) CHILD MASTER REGISTER
-- Keep historical records; normal app users must not delete children.
create table if not exists public.children (
    id uuid primary key default gen_random_uuid(),
    student_id text not null unique,
    first_name text not null,
    middle_name text,
    last_name text,
    date_of_birth date,
    gender text,
    admission_date date,
    class_id uuid references public.classes(id) on delete set null,
    roll_number text,
    school_name text,
    school_address text,
    household_family_id uuid references public.household_families(id) on delete set null,
    guardian_name text,
    guardian_relationship text,
    guardian_phone text,
    permanent_address text,
    current_address text,
    status text not null default 'active'
        check (status in ('active', 'transferred', 'left', 'completed')),
    leaving_date date,
    leaving_reason text,
    photo_storage_path text,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists children_class_id_idx on public.children(class_id);
create index if not exists children_status_idx on public.children(status);
create index if not exists children_household_family_id_idx on public.children(household_family_id);
create index if not exists children_name_idx on public.children(last_name, first_name);

-- 6) CHILDREN'S INSTITUTIONAL GROUP MEMBERSHIP HISTORY
create table if not exists public.group_memberships (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete restrict,
    family_group_id uuid not null references public.family_groups(id) on delete restrict,
    joined_at date not null default current_date,
    left_at date,
    notes text,
    created_at timestamptz not null default now(),
    check (left_at is null or left_at >= joined_at)
);
create index if not exists group_memberships_child_id_idx on public.group_memberships(child_id);
create index if not exists group_memberships_group_id_idx on public.group_memberships(family_group_id);
create unique index if not exists one_current_group_per_child
    on public.group_memberships(child_id) where left_at is null;

-- 7) TRANSFER HISTORY
create table if not exists public.student_transfers (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete restrict,
    from_class_id uuid references public.classes(id) on delete set null,
    to_class_id uuid references public.classes(id) on delete set null,
    transfer_date date not null default current_date,
    destination_school text,
    destination_address text,
    reason text,
    notes text,
    created_at timestamptz not null default now()
);
create index if not exists student_transfers_child_id_idx on public.student_transfers(child_id);

-- 8) STAFF REGISTER
create table if not exists public.staff (
    id uuid primary key default gen_random_uuid(),
    staff_code text unique,
    full_name text not null,
    designation text,
    phone text,
    email text,
    address text,
    joining_date date,
    leaving_date date,
    status text not null default 'active'
        check (status in ('active', 'inactive', 'left')),
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 9) DOCUMENT METADATA. Actual files are in private Storage buckets.
create table if not exists public.child_documents (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete restrict,
    document_type text not null
        check (document_type in (
            'photo', 'birth_certificate', 'registration_form',
            'transfer_certificate', 'medical', 'other'
        )),
    file_name text not null,
    bucket_id text not null
        check (bucket_id in ('student-photos', 'student-documents')),
    storage_path text not null,
    mime_type text,
    file_size_bytes bigint,
    uploaded_at timestamptz not null default now(),
    notes text,
    unique (bucket_id, storage_path)
);
create index if not exists child_documents_child_id_idx on public.child_documents(child_id);

-- 10) UPDATED_AT TRIGGERS
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists classes_set_updated_at on public.classes;
create trigger classes_set_updated_at before update on public.classes
for each row execute function public.set_updated_at();

drop trigger if exists household_families_set_updated_at on public.household_families;
create trigger household_families_set_updated_at before update on public.household_families
for each row execute function public.set_updated_at();

drop trigger if exists family_groups_set_updated_at on public.family_groups;
create trigger family_groups_set_updated_at before update on public.family_groups
for each row execute function public.set_updated_at();

drop trigger if exists children_set_updated_at on public.children;
create trigger children_set_updated_at before update on public.children
for each row execute function public.set_updated_at();

drop trigger if exists staff_set_updated_at on public.staff;
create trigger staff_set_updated_at before update on public.staff
for each row execute function public.set_updated_at();

-- 11) ENABLE RLS ON ALL APP TABLES
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.household_families enable row level security;
alter table public.family_groups enable row level security;
alter table public.children enable row level security;
alter table public.group_memberships enable row level security;
alter table public.student_transfers enable row level security;
alter table public.staff enable row level security;
alter table public.child_documents enable row level security;

-- Profiles: each user reads their own profile; only admin can manage profiles.
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all
on public.profiles for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

-- Shared helper: viewers and admins may read.
-- Only admin may insert/update. No delete policies on child history tables.
do $policy_setup$
declare
    t text;
begin
    foreach t in array array[
        'classes',
        'household_families',
        'family_groups',
        'children',
        'group_memberships',
        'student_transfers',
        'staff',
        'child_documents'
    ]
    loop
        execute format('drop policy if exists %I on public.%I', t || '_read_active_users', t);
        execute format(
            'create policy %I on public.%I for select to authenticated using ((select public.is_active_app_user()))',
            t || '_read_active_users', t
        );

        execute format('drop policy if exists %I on public.%I', t || '_admin_insert', t);
        execute format(
            'create policy %I on public.%I for insert to authenticated with check ((select public.is_admin()))',
            t || '_admin_insert', t
        );

        execute format('drop policy if exists %I on public.%I', t || '_admin_update', t);
        execute format(
            'create policy %I on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))',
            t || '_admin_update', t
        );

        execute format('drop policy if exists %I on public.%I', t || '_admin_delete', t);
        if t not in ('children', 'group_memberships', 'student_transfers', 'child_documents') then
            execute format(
                'create policy %I on public.%I for delete to authenticated using ((select public.is_admin()))',
                t || '_admin_delete', t
            );
        end if;
    end loop;
end
$policy_setup$;

-- Grant SQL privileges; RLS policies above decide which rows/actions are allowed.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
    public.profiles,
    public.classes,
    public.household_families,
    public.family_groups,
    public.children,
    public.group_memberships,
    public.student_transfers,
    public.staff,
    public.child_documents
to authenticated;

-- 12) PRIVATE STORAGE BUCKETS
-- Both buckets remain private. Viewers can read; only admin can upload/update/delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
    ('student-photos', 'student-photos', false, 10485760,
     array['image/jpeg', 'image/png', 'image/webp']),
    ('student-documents', 'student-documents', false, 26214400,
     array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists asha_files_read_active_users on storage.objects;
create policy asha_files_read_active_users
on storage.objects for select to authenticated
using (
    bucket_id in ('student-photos', 'student-documents')
    and (select public.is_active_app_user())
);

drop policy if exists asha_files_admin_upload on storage.objects;
create policy asha_files_admin_upload
on storage.objects for insert to authenticated
with check (
    bucket_id in ('student-photos', 'student-documents')
    and (select public.is_admin())
);

drop policy if exists asha_files_admin_update on storage.objects;
create policy asha_files_admin_update
on storage.objects for update to authenticated
using (
    bucket_id in ('student-photos', 'student-documents')
    and (select public.is_admin())
)
with check (
    bucket_id in ('student-photos', 'student-documents')
    and (select public.is_admin())
);

drop policy if exists asha_files_admin_delete on storage.objects;
create policy asha_files_admin_delete
on storage.objects for delete to authenticated
using (
    bucket_id in ('student-photos', 'student-documents')
    and (select public.is_admin())
);

commit;

-- 13) CREATE YOUR FIRST ADMIN ACCOUNT
-- First create your own user in Dashboard -> Authentication -> Users -> Add user.
-- Then copy that user's UUID and run the following separately, replacing the
-- placeholder. Do NOT share your password or secret key.
--
-- insert into public.profiles (id, full_name, role, is_active)
-- values ('PASTE-YOUR-AUTH-USER-UUID-HERE', 'ASHA Administrator', 'admin', true)
-- on conflict (id) do update
-- set full_name = excluded.full_name, role = 'admin', is_active = true;
--
-- To add viewers later: create an Auth user in the dashboard, then insert a
-- profile with role 'viewer'. Do not expose any public sign-up page.
--
-- IMPORTANT:
-- * Viewers can SELECT records and read private files only.
-- * Only admins can create/update records and upload/replace/delete files.
-- * Children, group membership, transfer history and document metadata have
--   no DELETE policy, preserving institutional history.
-- * Test with dummy data before entering real children's personal information.
