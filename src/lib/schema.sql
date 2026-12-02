-- ========================================================
-- BLE;P CAMPUS: COMPLETE PRODUCTION DATABASE SCHEMA
-- Strictly isolated per university channel via campus_id + RLS:
--   1. Student Profiles & Desk
--   2. Quad Scrapbook (2D Canvas, Stacks, Reactions)
--   3. Pebble Deck & Campus Vault (24h Drops & Peep)
--   4. Author Drop Stats & Viewers Sheet
--   5. Profile Pinned Desk Photos
--   6. Campus Waitlist
--
-- Safe to paste & run directly in Supabase SQL Editor on an
-- existing database: additive ALTER TABLE + idempotent policies.
-- ========================================================

-- 1. STUDENT PROFILES & DESK
create table if not exists public.profiles (
  id text primary key,
  campus_id text not null default 'parul.edu',
  name text default 'Alex Rivera',
  username text default 'alexrivera',
  discriminator text default '2026',
  bio_tagline text default 'coastal design & sonic experiments',
  department text default 'Des ''26',
  avatar_tag text default 'that''s me',
  avatar_uri text default 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
  theme_id text default 'sunset',
  anthem jsonb default null,
  placed_emojis jsonb default '[]'::jsonb,
  social_links jsonb default '[]'::jsonb,
  streak_count integer default 3,
  campus_reach integer default 142,
  total_reactions integer default 88,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. QUAD 2D SCRAPBOOK CANVAS (The Infinite Spatial Board)
create table if not exists public.quad_scrapbook_items (
  id text primary key,
  campus_id text not null default 'parul.edu',
  author_id text,
  author_name text default 'Anonymous Student',
  author_avatar text,
  type text default 'photo',
  media_uri text,
  video_uri text,
  thumbnail_uri text,
  caption text default '',
  spot text default 'Campus Quad',
  x double precision default 100,
  y double precision default 100,
  scale double precision default 1.0,
  rotation text default '0deg',
  is_pinned boolean default false,
  sparks_count integer default 0,
  reactions jsonb default '{"fire": {"count": 0, "users": []}, "coffee": {"count": 0, "users": []}, "zap": {"count": 0, "users": []}}'::jsonb,
  stack_items jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

-- 3. PEBBLE DECK & CAMPUS VAULT (24-Hour Disappearing Drops)
create table if not exists public.pebble_vault_drops (
  id text primary key,
  campus_id text not null default 'parul.edu',
  author_id text,
  author_name text default 'Student',
  author_handle text default '@student',
  author_avatar text,
  author_class text default 'Des ''26',
  media_uri text,
  video_uri text,
  thumbnail_uri text,
  media_type text default 'photo',
  caption text default '',
  location text default 'Campus',
  duration integer default 15,
  expires_at timestamptz default (now() + interval '24 hours'),
  created_at timestamptz default now()
);

-- 4. AUTHOR DROP STATS & VIEWERS SHEET (Real-time Insights)
create table if not exists public.pebble_stats_and_viewers (
  drop_id text primary key references public.pebble_vault_drops(id) on delete cascade,
  views_count integer default 0,
  reactions jsonb default '{"flame": 0, "sparkle": 0, "laugh": 0, "bolt": 0}'::jsonb,
  viewers jsonb default '[]'::jsonb,
  updated_at timestamptz default now()
);

-- 5. PROFILE PINNED DESK PHOTOS (Independent 4-slot personal photo showcase)
create table if not exists public.profile_pinned_photos (
  id text primary key,
  campus_id text not null default 'parul.edu',
  user_id text not null,
  image_uri text not null,
  aspect_ratio double precision default 0.75,
  rotation text default '-1.5deg',
  caption text default '',
  sort_order integer default 0,
  created_at timestamptz default now()
);

-- 6. CAMPUS WAITLIST (Non-allowlisted university email requests)
create table if not exists public.campus_waitlist (
  email text primary key,
  domain text not null,
  created_at timestamptz default now()
);

-- ========================================================
-- ADDITIVE MIGRATION FOR EXISTING TABLES & INDEXES
-- ========================================================

alter table public.profiles add column if not exists campus_id text not null default 'parul.edu';
alter table public.quad_scrapbook_items add column if not exists campus_id text not null default 'parul.edu';
alter table public.pebble_vault_drops add column if not exists campus_id text not null default 'parul.edu';
alter table public.profile_pinned_photos add column if not exists campus_id text not null default 'parul.edu';

-- Normalize any legacy 'parul' rows to canonical 'parul.edu'
update public.profiles set campus_id = 'parul.edu' where campus_id is null or trim(campus_id) in ('', 'parul');
update public.quad_scrapbook_items set campus_id = 'parul.edu' where campus_id is null or trim(campus_id) in ('', 'parul');
update public.pebble_vault_drops set campus_id = 'parul.edu' where campus_id is null or trim(campus_id) in ('', 'parul');
update public.profile_pinned_photos set campus_id = 'parul.edu' where campus_id is null or trim(campus_id) in ('', 'parul');

-- Scope username uniqueness per campus so Parul & Damodar don't collide
alter table public.profiles drop constraint if exists profiles_username_key;
create unique index if not exists idx_profiles_campus_username on public.profiles (campus_id, lower(username));

create index if not exists idx_profiles_campus_created on public.profiles (campus_id, created_at desc);
create index if not exists idx_quad_campus_created on public.quad_scrapbook_items (campus_id, created_at desc);
create index if not exists idx_pebble_campus_expires on public.pebble_vault_drops (campus_id, expires_at desc);
create index if not exists idx_pinned_campus_user on public.profile_pinned_photos (campus_id, user_id, sort_order asc);

-- ========================================================
-- SERVER-SIDE CAMPUS ENFORCEMENT (JWT + TRIGGERS + RPC)
-- ========================================================

-- Derives active campus_id strictly from authenticated JWT metadata/email.
-- NOTE: The 'anon' fallback to 'parul.edu' allows local Expo Dev Pass testing.
-- Before production launch (once Dev Pass is removed), replace `'parul.edu'` in
-- the ELSE branch with `null::text` to block all unauthenticated table access.
create or replace function public.current_campus_id()
returns text
language sql
stable
as $$
  select case
    when auth.role() = 'authenticated' then
      lower(coalesce(
        nullif(auth.jwt() -> 'user_metadata' ->> 'campus_id', ''),
        nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 2), ''),
        'parul.edu'
      ))
    else
      'parul.edu'
  end;
$$;

-- Trigger ensures authenticated users cannot spoof another campus_id on insert/update,
-- and unauthenticated anon Dev Pass sessions stay jailed inside 'parul.edu'.
create or replace function public.enforce_campus_id()
returns trigger
language plpgsql
as $$
begin
  if auth.role() = 'authenticated' then
    new.campus_id := public.current_campus_id();
  else
    new.campus_id := 'parul.edu';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_campus_id on public.profiles;
create trigger trg_profiles_campus_id
  before insert or update on public.profiles
  for each row execute function public.enforce_campus_id();

drop trigger if exists trg_quad_campus_id on public.quad_scrapbook_items;
create trigger trg_quad_campus_id
  before insert or update on public.quad_scrapbook_items
  for each row execute function public.enforce_campus_id();

drop trigger if exists trg_pebble_campus_id on public.pebble_vault_drops;
create trigger trg_pebble_campus_id
  before insert or update on public.pebble_vault_drops
  for each row execute function public.enforce_campus_id();

drop trigger if exists trg_pinned_campus_id on public.profile_pinned_photos;
create trigger trg_pinned_campus_id
  before insert or update on public.profile_pinned_photos
  for each row execute function public.enforce_campus_id();

-- Pre-auth username check scoped by target campus without exposing profile rows
create or replace function public.check_username_available(
  p_username text,
  p_campus_id text default 'parul.edu'
)
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.profiles
    where campus_id = lower(coalesce(nullif(trim(p_campus_id), ''), 'parul.edu'))
      and lower(username) = lower(trim(coalesce(p_username, '')))
  );
$$;

grant execute on function public.check_username_available(text, text) to anon, authenticated;

-- ========================================================
-- ROW LEVEL SECURITY (RLS) POLICIES (STRICT PER-CAMPUS)
-- ========================================================

alter table public.profiles enable row level security;
alter table public.quad_scrapbook_items enable row level security;
alter table public.pebble_vault_drops enable row level security;
alter table public.pebble_stats_and_viewers enable row level security;
alter table public.profile_pinned_photos enable row level security;
alter table public.campus_waitlist enable row level security;

-- Drop old open policies if upgrading from earlier schema
drop policy if exists "Public waitlist insert" on public.campus_waitlist;
drop policy if exists "Public waitlist read" on public.campus_waitlist;
drop policy if exists "Public profiles read" on public.profiles;
drop policy if exists "Public profiles modify" on public.profiles;
drop policy if exists "Public quad items read" on public.quad_scrapbook_items;
drop policy if exists "Public quad items modify" on public.quad_scrapbook_items;
drop policy if exists "Public pebble drops read" on public.pebble_vault_drops;
drop policy if exists "Public pebble drops modify" on public.pebble_vault_drops;
drop policy if exists "Public drop stats read" on public.pebble_stats_and_viewers;
drop policy if exists "Public drop stats modify" on public.pebble_stats_and_viewers;
drop policy if exists "Public pinned photos read" on public.profile_pinned_photos;
drop policy if exists "Public pinned photos modify" on public.profile_pinned_photos;

drop policy if exists "Campus waitlist insert" on public.campus_waitlist;
drop policy if exists "Campus profiles isolation" on public.profiles;
drop policy if exists "Campus quad isolation" on public.quad_scrapbook_items;
drop policy if exists "Campus pebble isolation" on public.pebble_vault_drops;
drop policy if exists "Campus drop stats isolation" on public.pebble_stats_and_viewers;
drop policy if exists "Campus pinned photos isolation" on public.profile_pinned_photos;

-- Waitlist: anyone can submit their email to request a new campus (no public reads)
create policy "Campus waitlist insert"
  on public.campus_waitlist for insert
  with check (true);

-- Profiles: strict campus_id isolation
create policy "Campus profiles isolation"
  on public.profiles for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

-- Quad Scrapbook: strict campus_id isolation
create policy "Campus quad isolation"
  on public.quad_scrapbook_items for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

-- Pebble Drops: strict campus_id isolation
create policy "Campus pebble isolation"
  on public.pebble_vault_drops for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

-- Pebble Stats & Viewers: inherits parent drop's campus_id
create policy "Campus drop stats isolation"
  on public.pebble_stats_and_viewers for all
  using (
    exists (
      select 1 from public.pebble_vault_drops d
      where d.id = drop_id and d.campus_id = public.current_campus_id()
    )
  )
  with check (
    exists (
      select 1 from public.pebble_vault_drops d
      where d.id = drop_id and d.campus_id = public.current_campus_id()
    )
  );

-- Pinned Desk Photos: strict campus_id isolation
create policy "Campus pinned photos isolation"
  on public.profile_pinned_photos for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

-- Enable Realtime live broadcasting on Quad Scrapbook, Drop stats & Pebble drops
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quad_scrapbook_items'
  ) then
    alter publication supabase_realtime add table public.quad_scrapbook_items;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pebble_stats_and_viewers'
  ) then
    alter publication supabase_realtime add table public.pebble_stats_and_viewers;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pebble_vault_drops'
  ) then
    alter publication supabase_realtime add table public.pebble_vault_drops;
  end if;
end $$;

-- ========================================================
-- STORAGE BUCKET FOR PHOTOS & VIDEOS
-- ========================================================
insert into storage.buckets (id, name, public)
values ('sparks-media', 'sparks-media', true)
on conflict (id) do nothing;

drop policy if exists "Public sparks-media read" on storage.objects;
drop policy if exists "Public sparks-media insert" on storage.objects;

create policy "Public sparks-media read" on storage.objects for select using (bucket_id = 'sparks-media');
create policy "Public sparks-media insert" on storage.objects for insert with check (bucket_id = 'sparks-media');

-- ========================================================
-- 7. SAFETY, BLOCKS, REPORTS & ANTI-IMPERSONATION APPEALS
-- ========================================================

alter table public.profiles add column if not exists account_status text not null default 'active';

create table if not exists public.user_blocks (
  id text primary key,
  campus_id text not null default 'parul.edu',
  blocker_id text not null,
  blocked_id text not null,
  blocked_handle text default '',
  blocked_name text default '',
  blocked_avatar text default '',
  created_at timestamptz default now()
);

create unique index if not exists idx_user_blocks_unique
  on public.user_blocks (campus_id, blocker_id, blocked_id);
create index if not exists idx_user_blocks_blocker
  on public.user_blocks (campus_id, blocker_id);

create table if not exists public.content_reports (
  id text primary key,
  campus_id text not null default 'parul.edu',
  reporter_id text not null,
  target_type text not null, -- 'pebble' | 'quad' | 'profile'
  target_id text not null,
  target_author_id text default '',
  target_author_handle text default '',
  reason text not null, -- 'impersonation' | 'harassment' | 'inappropriate' | 'spam'
  details text default '',
  status text not null default 'open', -- 'open' | 'reviewed' | 'dismissed' | 'actioned'
  created_at timestamptz default now()
);

create unique index if not exists idx_content_reports_unique_reporter
  on public.content_reports (campus_id, reporter_id, target_type, target_id);
create index if not exists idx_content_reports_author_reason
  on public.content_reports (campus_id, target_author_id, reason, created_at desc);

create table if not exists public.identity_appeals (
  id text primary key,
  campus_id text not null default 'parul.edu',
  user_id text not null,
  user_handle text default '',
  id_card_uri text not null,
  selfie_uri text not null,
  note text default '',
  status text not null default 'pending', -- 'pending' | 'approved' | 'rejected'
  created_at timestamptz default now()
);

drop trigger if exists trg_user_blocks_campus_id on public.user_blocks;
create trigger trg_user_blocks_campus_id
  before insert or update on public.user_blocks
  for each row execute function public.enforce_campus_id();

drop trigger if exists trg_content_reports_campus_id on public.content_reports;
create trigger trg_content_reports_campus_id
  before insert or update on public.content_reports
  for each row execute function public.enforce_campus_id();

drop trigger if exists trg_identity_appeals_campus_id on public.identity_appeals;
create trigger trg_identity_appeals_campus_id
  before insert or update on public.identity_appeals
  for each row execute function public.enforce_campus_id();

-- Auto-restrict account if >= 5 UNIQUE reporters flag it for impersonation/fake_account in 7 days.
-- Accounts with account_status = 'verified' are immune so bullies cannot re-lock verified students.
create or replace function public.handle_impersonation_report_threshold()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  unique_reporters integer := 0;
begin
  if new.reason in ('impersonation', 'fake_account')
     and coalesce(trim(new.target_author_id), '') <> '' then
    select count(distinct reporter_id)
      into unique_reporters
      from public.content_reports
      where campus_id = new.campus_id
        and target_author_id = new.target_author_id
        and reason in ('impersonation', 'fake_account')
        and created_at >= (now() - interval '7 days');

    if unique_reporters >= 5 then
      update public.profiles
         set account_status = 'restricted',
             updated_at = now()
       where campus_id = new.campus_id
         and (id = new.target_author_id or lower(username) = lower(coalesce(nullif(trim(new.target_author_handle), ''), '__none__')))
         and account_status = 'active';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_impersonation_report_threshold on public.content_reports;
create trigger trg_impersonation_report_threshold
  after insert on public.content_reports
  for each row execute function public.handle_impersonation_report_threshold();

alter table public.user_blocks enable row level security;
alter table public.content_reports enable row level security;
alter table public.identity_appeals enable row level security;

drop policy if exists "Campus blocks isolation" on public.user_blocks;
create policy "Campus blocks isolation"
  on public.user_blocks for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

drop policy if exists "Campus reports insert" on public.content_reports;
create policy "Campus reports insert"
  on public.content_reports for insert
  with check (campus_id = public.current_campus_id());

drop policy if exists "Campus reports read own" on public.content_reports;
create policy "Campus reports read own"
  on public.content_reports for select
  using (campus_id = public.current_campus_id());

drop policy if exists "Campus appeals isolation" on public.identity_appeals;
create policy "Campus appeals isolation"
  on public.identity_appeals for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

-- ========================================================
-- 8. CROSS-CAMPUS FOUNDER / ADMIN MODERATION POLICIES
-- Allows authenticated founder/admin email(s) to read and
-- moderate appeals, reports, posts, and profiles across ALL campuses.
-- ========================================================
create or replace function public.is_blep_admin()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) in (
    'esnanbiswas@gmail.com'
  );
$$;

drop policy if exists "Admin all campuses profiles" on public.profiles;
create policy "Admin all campuses profiles"
  on public.profiles for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

drop policy if exists "Admin all campuses appeals" on public.identity_appeals;
create policy "Admin all campuses appeals"
  on public.identity_appeals for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

drop policy if exists "Admin all campuses reports" on public.content_reports;
create policy "Admin all campuses reports"
  on public.content_reports for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

drop policy if exists "Admin all campuses pebble" on public.pebble_vault_drops;
create policy "Admin all campuses pebble"
  on public.pebble_vault_drops for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

drop policy if exists "Admin all campuses quad" on public.quad_scrapbook_items;
create policy "Admin all campuses quad"
  on public.quad_scrapbook_items for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

drop policy if exists "Admin all campuses blocks" on public.user_blocks;
create policy "Admin all campuses blocks"
  on public.user_blocks for all
  using (public.is_blep_admin())
  with check (public.is_blep_admin());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end $$;

-- Allow an authenticated user to permanently delete their own Supabase Auth account (App Store compliance)
create or replace function public.delete_own_auth_user()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is not null then
    delete from auth.users where id = auth.uid();
  end if;
end;
$$;
revoke all on function public.delete_own_auth_user() from public;
grant execute on function public.delete_own_auth_user() to authenticated;

-- ========================================================
-- 9. 5-REPORTER POST AUTO-HIDE (NSFW / SPAM / HARASSMENT)
-- ========================================================
alter table public.pebble_vault_drops
  add column if not exists is_under_review boolean default false;

alter table public.quad_scrapbook_items
  add column if not exists is_under_review boolean default false;

create or replace function public.handle_post_report_threshold()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  open_reporters integer;
begin
  if new.target_type in ('pebble', 'quad')
     and new.reason in ('inappropriate', 'spam', 'harassment') then
    select count(distinct reporter_id)
      into open_reporters
      from public.content_reports
      where campus_id = new.campus_id
        and target_type = new.target_type
        and target_id = new.target_id
        and reason in ('inappropriate', 'spam', 'harassment')
        and status = 'open';

    if new.target_type = 'pebble' then
      update public.pebble_vault_drops
         set is_under_review = (open_reporters >= 5)
       where campus_id = new.campus_id
         and id = new.target_id;
    elsif new.target_type = 'quad' then
      update public.quad_scrapbook_items
         set is_under_review = (open_reporters >= 5)
       where campus_id = new.campus_id
         and id = new.target_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_post_report_threshold on public.content_reports;
create trigger trg_post_report_threshold
  after insert or update on public.content_reports
  for each row execute function public.handle_post_report_threshold();
