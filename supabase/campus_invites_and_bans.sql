-- ============================================================================
-- ble;p Additive Migration: Dynamic Campuses, Invite Codes & Permanent Email Bans
-- SAFE: Does NOT alter any existing feed/social RLS policies or lock out existing users.
-- Run this in the Supabase SQL Editor when ready to enable invite-code campuses.
-- ============================================================================

-- 1. Canonical email normalizer (strips Gmail dots and +aliases so bans cannot be bypassed)
create or replace function public.normalize_canonical_email(p_email text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text := lower(trim(coalesce(p_email, '')));
  v_local text;
  v_domain text;
begin
  if v_clean = '' or position('@' in v_clean) = 0 then
    return v_clean;
  end if;

  v_local := split_part(v_clean, '@', 1);
  v_domain := split_part(v_clean, '@', 2);

  if v_domain in ('gmail.com', 'googlemail.com') then
    v_domain := 'gmail.com';
    if position('+' in v_local) > 0 then
      v_local := split_part(v_local, '+', 1);
    end if;
    v_local := replace(v_local, '.', '');
  end if;

  return v_local || '@' || v_domain;
end;
$$;

-- 2. Dynamic Campuses registry
create table if not exists public.campuses (
  id text primary key,
  name text not null,
  email_domains text[] not null default '{}',
  requires_invite boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.campuses enable row level security;

drop policy if exists "Campuses readable by all" on public.campuses;
create policy "Campuses readable by all"
  on public.campuses for select
  using (is_active = true or public.is_blep_admin());

drop policy if exists "Campuses managed by admin" on public.campuses;
create policy "Campuses managed by admin"
  on public.campuses for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

insert into public.campuses (id, name, email_domains, requires_invite, is_active)
values
  ('parul.edu', 'Parul University', array['paruluniversity.ac.in', 'goa.paruluniversity.ac.in', 'parul.edu'], false, true),
  ('damodar.edu', 'Damodar College', array[]::text[], true, true)
on conflict (id) do nothing;

-- 3. Campus Invite Codes (Discord-style vanity codes per college)
create table if not exists public.campus_invite_codes (
  code text primary key,
  campus_id text not null references public.campuses(id) on delete cascade,
  max_uses integer,
  uses_count integer not null default 0,
  expires_at timestamptz,
  is_active boolean not null default true,
  notes text,
  created_by text,
  created_at timestamptz not null default now()
);

alter table public.campus_invite_codes enable row level security;

drop policy if exists "Invite codes managed by admin" on public.campus_invite_codes;
create policy "Invite codes managed by admin"
  on public.campus_invite_codes for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

-- 4. Permanent Email Bans (canonical email key)
create table if not exists public.banned_emails (
  email_canonical text primary key,
  raw_email text,
  reason text,
  banned_by text,
  created_at timestamptz not null default now()
);

alter table public.banned_emails enable row level security;

drop policy if exists "Banned emails managed by admin" on public.banned_emails;
create policy "Banned emails managed by admin"
  on public.banned_emails for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

-- 5. Additive columns on profiles (defaults keep ALL existing users verified & untouched)
alter table public.profiles
  add column if not exists campus_verified boolean not null default true;

alter table public.profiles
  add column if not exists invite_code_used text;

alter table public.profiles
  add column if not exists campus_id_locked boolean not null default true;

-- 6. Trigger: block permanently banned emails from creating a profile
create or replace function public.block_banned_email_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_canonical text;
begin
  select u.email into v_email
  from auth.users u
  where u.id::text = new.id;

  if v_email is not null then
    v_canonical := public.normalize_canonical_email(v_email);
    if exists (select 1 from public.banned_emails b where b.email_canonical = v_canonical) then
      raise exception 'This email is permanently banned from ble;p.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_block_banned_email on public.profiles;
create trigger trg_block_banned_email
  before insert on public.profiles
  for each row
  execute function public.block_banned_email_profile_insert();

-- 7. RPC: Check if an email is permanently banned (safe for anon signup screen)
create or replace function public.is_email_banned(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.banned_emails b
    where b.email_canonical = public.normalize_canonical_email(p_email)
  );
$$;

grant execute on function public.is_email_banned(text) to anon, authenticated;

-- 8. RPC: Validate a Campus Invite Code before showing confirmation modal
create or replace function public.validate_campus_invite_code(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_row record;
begin
  if v_code = '' then
    return jsonb_build_object('valid', false, 'error', 'Enter a Campus Invite Code.');
  end if;

  select ic.*, c.name as campus_name, c.is_active as campus_active
  into v_row
  from public.campus_invite_codes ic
  join public.campuses c on c.id = ic.campus_id
  where upper(ic.code) = v_code
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'error', 'Invalid Campus Invite Code.');
  end if;

  if not v_row.is_active or not v_row.campus_active then
    return jsonb_build_object('valid', false, 'error', 'This invite code is no longer active.');
  end if;

  if v_row.expires_at is not null and v_row.expires_at <= now() then
    return jsonb_build_object('valid', false, 'error', 'This invite code has expired.');
  end if;

  if v_row.max_uses is not null and v_row.uses_count >= v_row.max_uses then
    return jsonb_build_object('valid', false, 'error', 'This invite code has reached its max uses.');
  end if;

  return jsonb_build_object(
    'valid', true,
    'code', v_row.code,
    'campus_id', v_row.campus_id,
    'campus_name', v_row.campus_name
  );
end;
$$;

grant execute on function public.validate_campus_invite_code(text) to anon, authenticated;

-- 9. RPC: Redeem a Campus Invite Code (increments uses_count & stamps invite metadata)
create or replace function public.redeem_campus_invite_code(p_code text, p_user_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_row record;
  v_uid text := coalesce(nullif(trim(p_user_id), ''), auth.uid()::text);
begin
  select ic.*, c.name as campus_name, c.is_active as campus_active
  into v_row
  from public.campus_invite_codes ic
  join public.campuses c on c.id = ic.campus_id
  where upper(ic.code) = v_code
  for update;

  if not found then
    return jsonb_build_object('valid', false, 'error', 'Invalid Campus Invite Code.');
  end if;

  if not v_row.is_active or not v_row.campus_active then
    return jsonb_build_object('valid', false, 'error', 'This invite code is no longer active.');
  end if;

  if v_row.expires_at is not null and v_row.expires_at <= now() then
    return jsonb_build_object('valid', false, 'error', 'This invite code has expired.');
  end if;

  if v_row.max_uses is not null and v_row.uses_count >= v_row.max_uses then
    return jsonb_build_object('valid', false, 'error', 'This invite code has reached its max uses.');
  end if;

  update public.campus_invite_codes
  set uses_count = uses_count + 1
  where code = v_row.code;

  if v_uid is not null and v_uid <> '' then
    update public.profiles
    set
      campus_verified = false,
      invite_code_used = v_row.code,
      campus_id_locked = true
    where id = v_uid;
  end if;

  return jsonb_build_object(
    'valid', true,
    'code', v_row.code,
    'campus_id', v_row.campus_id,
    'campus_name', v_row.campus_name
  );
end;
$$;

grant execute on function public.redeem_campus_invite_code(text, text) to anon, authenticated;

-- Example: To create a test invite code for Damodar College, run:
-- insert into public.campus_invite_codes (code, campus_id, max_uses, notes)
-- values ('DAMODAR26', 'damodar.edu', 100, 'Initial launch code for Damodar College');
