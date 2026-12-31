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
  if tg_op = 'INSERT' then
    if auth.role() = 'authenticated' then
      new.campus_id := public.current_campus_id();
    else
      new.campus_id := coalesce(nullif(trim(new.campus_id), ''), 'parul.edu');
    end if;
  elsif tg_op = 'UPDATE' then
    if auth.role() = 'authenticated' and (new.campus_id is distinct from old.campus_id) then
      new.campus_id := old.campus_id;
    else
      new.campus_id := coalesce(nullif(trim(new.campus_id), ''), old.campus_id, 'parul.edu');
    end if;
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
    'esnanbiswas@gmail.com',
    'rhblaze.10@gmail.com'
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

-- ========================================================
-- 10. MUTUAL FRIENDS SYSTEM & PEBBLE AUDIENCE ('campus' | 'friends')
-- ========================================================
create table if not exists public.campus_friends (
  id text primary key,
  campus_id text not null default 'parul.edu',
  requester_id text not null,
  requester_handle text,
  requester_name text,
  requester_avatar text,
  requester_department text,
  addressee_id text not null,
  addressee_handle text,
  addressee_name text,
  addressee_avatar text,
  addressee_department text,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_campus_friends_campus_req on public.campus_friends (campus_id, requester_id);
create index if not exists idx_campus_friends_campus_addr on public.campus_friends (campus_id, addressee_id);

alter table public.campus_friends enable row level security;
drop policy if exists "Campus friends isolation" on public.campus_friends;
create policy "Campus friends isolation"
  on public.campus_friends for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

alter table public.pebble_vault_drops
  add column if not exists audience text default 'campus';

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'campus_friends'
  ) then
    alter publication supabase_realtime add table public.campus_friends;
  end if;
exception when others then null;
end $$;

-- ========================================================
-- 11. CAMPUS NOTIFICATIONS (ZERO-SPAM ACTIVITY FEED)
-- ========================================================
create table if not exists public.campus_notifications (
  id text primary key,
  campus_id text not null default 'parul.edu',
  recipient_id text not null,
  actor_id text not null,
  actor_name text,
  actor_handle text,
  actor_avatar text,
  type text not null,
  target_id text,
  target_preview_uri text,
  message text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);

create index if not exists idx_campus_notifications_recipient
  on public.campus_notifications (campus_id, recipient_id, created_at desc);

alter table public.campus_notifications enable row level security;
drop policy if exists "Campus notifications isolation" on public.campus_notifications;
create policy "Campus notifications isolation"
  on public.campus_notifications for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'campus_notifications'
  ) then
    alter publication supabase_realtime add table public.campus_notifications;
  end if;
exception when others then null;
end $$;

-- ========================================================
-- 12. EXPO PUSH NOTIFICATIONS (LOCK-SCREEN ALERTS)
-- ========================================================
alter table public.profiles
  add column if not exists expo_push_token text;

-- ========================================================
-- 13. PEBBLE COMMENTS & COMMENT LIKES (STORY-STYLE REPLIES)
-- ========================================================
create table if not exists public.pebble_comments (
  id text primary key,
  campus_id text not null default 'parul.edu',
  drop_id text not null references public.pebble_vault_drops(id) on delete cascade,
  author_id text not null,
  author_name text not null,
  author_handle text not null,
  author_avatar text,
  body text not null,
  reply_to_handle text,
  liked_by jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

create index if not exists idx_pebble_comments_drop
  on public.pebble_comments (campus_id, drop_id, created_at asc);

alter table public.pebble_comments enable row level security;
drop policy if exists "Campus pebble comments isolation" on public.pebble_comments;
create policy "Campus pebble comments isolation"
  on public.pebble_comments for all
  using (campus_id = public.current_campus_id())
  with check (campus_id = public.current_campus_id());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pebble_comments'
  ) then
    alter publication supabase_realtime add table public.pebble_comments;
  end if;
exception when others then null;
end $$;

-- ========================================================
-- 14. CROSS-CAMPUS FRIENDS & QR LOOKUP SUPPORT
-- ========================================================
-- Helper: check if target_user_id is an accepted friend of the current user (across any campus)
create or replace function public.is_accepted_friend(target_user_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.campus_friends cf
    where cf.status = 'accepted'
      and (
        (cf.requester_id = auth.uid()::text and cf.addressee_id = target_user_id)
        or (cf.addressee_id = auth.uid()::text and cf.requester_id = target_user_id)
      )
  );
$$;

-- Helper: check if target_user_id has any friend relationship (pending or accepted) with current user
create or replace function public.has_friend_link(target_user_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.campus_friends cf
    where (cf.requester_id = auth.uid()::text and cf.addressee_id = target_user_id)
       or (cf.addressee_id = auth.uid()::text and cf.requester_id = target_user_id)
  );
$$;

-- RPC: look up a profile across campuses when scanned via ble;p QR or exact handle
create or replace function public.lookup_profile_by_qr(
  p_identifier text,
  p_campus_id text default null
)
returns setof public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select p.*
  from public.profiles p
  where coalesce(p.account_status, 'active') <> 'suspended'
    and (
      p_campus_id is null
      or trim(p_campus_id) = ''
      or lower(p.campus_id) = lower(trim(p_campus_id))
    )
    and (
      lower(p.username) = lower(regexp_replace(trim(p_identifier), '^@', ''))
      or lower(p.id) = lower(trim(p_identifier))
    )
  order by (case when lower(p.campus_id) = lower(public.current_campus_id()) then 0 else 1 end)
  limit 1;
$$;

-- Allow cross-campus friend rows where current user is requester or addressee
drop policy if exists "Campus friends isolation" on public.campus_friends;
create policy "Campus friends isolation"
  on public.campus_friends for all
  using (
    campus_id = public.current_campus_id()
    or auth.uid()::text in (requester_id, addressee_id)
  )
  with check (
    campus_id = public.current_campus_id()
    or auth.uid()::text in (requester_id, addressee_id)
  );

-- Allow reading profiles of accepted/pending cross-campus friends (in addition to same campus)
drop policy if exists "Campus profiles isolation" on public.profiles;
create policy "Campus profiles isolation"
  on public.profiles for all
  using (
    campus_id = public.current_campus_id()
    or id = auth.uid()::text
    or public.has_friend_link(id)
  )
  with check (campus_id = public.current_campus_id());

-- Allow reading pinned Desk photos of self, same campus, or accepted cross-campus friends
drop policy if exists "Campus pinned photos isolation" on public.profile_pinned_photos;
create policy "Campus pinned photos isolation"
  on public.profile_pinned_photos for all
  using (
    campus_id = public.current_campus_id()
    or user_id = auth.uid()::text
    or public.is_accepted_friend(user_id)
  )
  with check (campus_id = public.current_campus_id());

-- Allow reading Pebbles of accepted cross-campus friends
drop policy if exists "Campus pebble isolation" on public.pebble_vault_drops;
create policy "Campus pebble isolation"
  on public.pebble_vault_drops for all
  using (
    campus_id = public.current_campus_id()
    or public.is_accepted_friend(author_id)
  )
  with check (campus_id = public.current_campus_id());

-- Allow reading/updating Pebble stats & reactions for accepted cross-campus friends' drops
drop policy if exists "Campus pebble stats isolation" on public.pebble_stats_and_viewers;
create policy "Campus pebble stats isolation"
  on public.pebble_stats_and_viewers for all
  using (
    exists (
      select 1 from public.pebble_vault_drops d
      where d.id = drop_id
        and (d.campus_id = public.current_campus_id() or public.is_accepted_friend(d.author_id))
    )
  )
  with check (
    exists (
      select 1 from public.pebble_vault_drops d
      where d.id = drop_id
        and (d.campus_id = public.current_campus_id() or public.is_accepted_friend(d.author_id))
    )
  );

-- Allow reading/adding/liking Pebble comments on accepted cross-campus friends' drops
drop policy if exists "Campus pebble comments isolation" on public.pebble_comments;
create policy "Campus pebble comments isolation"
  on public.pebble_comments for all
  using (
    exists (
      select 1 from public.pebble_vault_drops d
      where d.id = drop_id
        and (d.campus_id = public.current_campus_id() or public.is_accepted_friend(d.author_id))
    )
  )
  with check (
    exists (
      select 1 from public.pebble_vault_drops d
      where d.id = drop_id
        and (d.campus_id = public.current_campus_id() or public.is_accepted_friend(d.author_id))
    )
  );

-- Allow cross-campus notifications for recipients & actors (and allow recipients to mark as read)
drop policy if exists "Campus notifications isolation" on public.campus_notifications;
create policy "Campus notifications isolation"
  on public.campus_notifications for all
  using (
    campus_id = public.current_campus_id()
    or recipient_id = auth.uid()::text
  )
  with check (
    campus_id = public.current_campus_id()
    or actor_id = auth.uid()::text
    or recipient_id = auth.uid()::text
  );

-- RPC: fetch accepted Crew rows for a specific peer Desk (supports cross-campus QR & mutuals)
create or replace function public.lookup_peer_accepted_friends(
  p_target_id text,
  p_target_handle text default null
)
returns setof public.campus_friends
language sql
stable
security definer
set search_path = public
as $$
  select cf.*
  from public.campus_friends cf
  where cf.status = 'accepted'
    and (
      (nullif(trim(p_target_id), '') is not null and (cf.requester_id = trim(p_target_id) or cf.addressee_id = trim(p_target_id)))
      or (
        nullif(regexp_replace(trim(coalesce(p_target_handle, '')), '^@', ''), '') is not null
        and (
          lower(regexp_replace(coalesce(cf.requester_handle, ''), '^@', '')) = lower(regexp_replace(trim(p_target_handle), '^@', ''))
          or lower(regexp_replace(coalesce(cf.addressee_handle, ''), '^@', '')) = lower(regexp_replace(trim(p_target_handle), '^@', ''))
        )
      )
    )
  order by cf.updated_at desc;
$$;

-- RPC: fetch pinned Desk photos for a specific peer Desk (supports cross-campus QR preview)
create or replace function public.lookup_peer_pinned_photos(
  p_user_ids text[]
)
returns setof public.profile_pinned_photos
language sql
stable
security definer
set search_path = public
as $$
  select pp.*
  from public.profile_pinned_photos pp
  where pp.user_id = any(p_user_ids)
  order by pp.sort_order asc, pp.created_at desc
  limit 4;
$$;

-- RPC: detach device push token from any other account (across all campuses) and assign to current user
create or replace function public.claim_expo_push_token(
  p_token text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or nullif(trim(p_token), '') is null then
    return;
  end if;
  update public.profiles
  set expo_push_token = null
  where expo_push_token = trim(p_token)
    and id <> auth.uid()::text;

  update public.profiles
  set expo_push_token = trim(p_token),
      updated_at = now()
  where id = auth.uid()::text;
end;
$$;

-- RPC: fetch active 24h Pebble drops + stats for a viewer (own campus + accepted cross-campus friends)
create or replace function public.fetch_pebble_drops_for_viewer(
  p_viewer_id text,
  p_viewer_campus text default 'parul.edu'
)
returns table (
  id text,
  campus_id text,
  author_id text,
  author_name text,
  author_handle text,
  author_avatar text,
  author_class text,
  media_uri text,
  thumbnail_uri text,
  video_uri text,
  media_type text,
  audience text,
  caption text,
  location text,
  duration integer,
  is_under_review boolean,
  created_at timestamptz,
  expires_at timestamptz,
  views_count integer,
  reactions jsonb,
  viewers jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    d.id,
    d.campus_id,
    d.author_id,
    d.author_name,
    d.author_handle,
    d.author_avatar,
    d.author_class,
    d.media_uri,
    d.thumbnail_uri,
    d.video_uri,
    d.media_type,
    d.audience,
    d.caption,
    d.location,
    d.duration,
    d.is_under_review,
    d.created_at,
    d.expires_at,
    coalesce(s.views_count, 0) as views_count,
    coalesce(s.reactions, '{"flame": 0, "sparkle": 0, "laugh": 0, "bolt": 0}'::jsonb) as reactions,
    coalesce(s.viewers, '[]'::jsonb) as viewers
  from public.pebble_vault_drops d
  left join public.pebble_stats_and_viewers s on s.drop_id = d.id
  where d.expires_at > now()
    and coalesce(d.is_under_review, false) = false
    and (
      lower(d.campus_id) = lower(coalesce(nullif(trim(p_viewer_campus), ''), 'parul.edu'))
      or d.author_id = trim(coalesce(p_viewer_id, ''))
      or exists (
        select 1
        from public.campus_friends cf
        where cf.status = 'accepted'
          and (
            (cf.requester_id = trim(coalesce(p_viewer_id, '')) and cf.addressee_id = d.author_id)
            or (cf.addressee_id = trim(coalesce(p_viewer_id, '')) and cf.requester_id = d.author_id)
          )
      )
    )8
  order by d.created_at desc;
$$;

-- RPC: record a Pebble view across campuses while preserving any existing reaction on that viewer
create or replace function public.record_pebble_viewer(
  p_drop_id text,
  p_viewer jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing jsonb;
  v_reactions jsonb;
  v_views_count integer;
  v_uid text := lower(trim(coalesce(p_viewer->>'id', '')));
  v_handle text := lower(regexp_replace(trim(coalesce(p_viewer->>'handle', '')), '^@', ''));
  v_prev_reaction text := null;
  v_elem jsonb;
  v_filtered jsonb := '[]'::jsonb;
  v_new_entry jsonb;
begin
  if nullif(trim(coalesce(p_drop_id, '')), '') is null then
    return;
  end if;

  select viewers, reactions, views_count
  into v_existing, v_reactions, v_views_count
  from public.pebble_stats_and_viewers
  where drop_id = p_drop_id;

  v_existing := coalesce(v_existing, '[]'::jsonb);

  for v_elem in select * from jsonb_array_elements(v_existing)
  loop
    if (v_uid <> '' and lower(trim(coalesce(v_elem->>'id', ''))) = v_uid)
       or (v_handle <> '' and lower(regexp_replace(trim(coalesce(v_elem->>'handle', '')), '^@', '')) = v_handle) then
      if v_prev_reaction is null and nullif(trim(coalesce(v_elem->>'reaction', '')), '') is not null then
        v_prev_reaction := v_elem->>'reaction';
      end if;
    else
      v_filtered := v_filtered || jsonb_build_array(v_elem);
    end if;
  end loop;

  v_new_entry := p_viewer || jsonb_build_object(
    'viewedAt', (extract(epoch from now()) * 1000)::bigint,
    'timeAgo', 'just now'
  );
  if v_prev_reaction is not null then
    v_new_entry := v_new_entry || jsonb_build_object('reaction', v_prev_reaction);
  end if;

  v_filtered := jsonb_build_array(v_new_entry) || v_filtered;

  insert into public.pebble_stats_and_viewers (drop_id, views_count, reactions, viewers, updated_at)
  values (
    p_drop_id,
    greatest(coalesce(v_views_count, 1), jsonb_array_length(v_filtered)),
    coalesce(v_reactions, '{}'::jsonb),
    v_filtered,
    now()
  )
  on conflict (drop_id) do update
  set views_count = greatest(coalesce(pebble_stats_and_viewers.views_count, 1), jsonb_array_length(v_filtered)),
      viewers = v_filtered,
      updated_at = now();
end;
$$;

-- RPC: toggle/set a Pebble reaction across campuses and recompute reaction counts
create or replace function public.record_pebble_reaction(
  p_drop_id text,
  p_emoji text,
  p_user jsonb
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing jsonb;
  v_views_count integer;
  v_uid text := lower(trim(coalesce(p_user->>'id', '')));
  v_handle text := lower(regexp_replace(trim(coalesce(p_user->>'handle', '')), '^@', ''));
  v_prev_reaction text := null;
  v_next_reaction text := null;
  v_elem jsonb;
  v_updated jsonb := '[]'::jsonb;
  v_found boolean := false;
  v_new_entry jsonb;
  v_reactions jsonb := '{}'::jsonb;
  v_rx text;
begin
  if nullif(trim(coalesce(p_drop_id, '')), '') is null or nullif(trim(coalesce(p_emoji, '')), '') is null then
    return null;
  end if;

  select viewers, views_count
  into v_existing, v_views_count
  from public.pebble_stats_and_viewers
  where drop_id = p_drop_id;

  v_existing := coalesce(v_existing, '[]'::jsonb);

  for v_elem in select * from jsonb_array_elements(v_existing)
  loop
    if (v_uid <> '' and lower(trim(coalesce(v_elem->>'id', ''))) = v_uid)
       or (v_handle <> '' and lower(regexp_replace(trim(coalesce(v_elem->>'handle', '')), '^@', '')) = v_handle) then
      if not v_found then
        v_found := true;
        v_prev_reaction := nullif(trim(coalesce(v_elem->>'reaction', '')), '');
        if v_prev_reaction = p_emoji then
          v_next_reaction := null;
          v_elem := v_elem - 'reaction';
        else
          v_next_reaction := p_emoji;
          v_elem := v_elem || jsonb_build_object(
            'id', coalesce(nullif(trim(coalesce(p_user->>'id', '')), ''), v_elem->>'id'),
            'name', coalesce(nullif(trim(coalesce(p_user->>'name', '')), ''), v_elem->>'name'),
            'handle', coalesce(nullif(trim(coalesce(p_user->>'handle', '')), ''), v_elem->>'handle'),
            'avatar', coalesce(nullif(trim(coalesce(p_user->>'avatar', '')), ''), v_elem->>'avatar'),
            'reaction', p_emoji,
            'viewedAt', (extract(epoch from now()) * 1000)::bigint,
            'timeAgo', 'just now'
          );
        end if;
        v_updated := v_updated || jsonb_build_array(v_elem);
      end if;
    else
      v_updated := v_updated || jsonb_build_array(v_elem);
    end if;
  end loop;

  if not v_found then
    v_next_reaction := p_emoji;
    v_new_entry := p_user || jsonb_build_object(
      'reaction', p_emoji,
      'viewedAt', (extract(epoch from now()) * 1000)::bigint,
      'timeAgo', 'just now'
    );
    v_updated := jsonb_build_array(v_new_entry) || v_updated;
  end if;

  for v_elem in select * from jsonb_array_elements(v_updated)
  loop
    v_rx := nullif(trim(coalesce(v_elem->>'reaction', '')), '');
    if v_rx is not null then
      v_reactions := jsonb_set(
        v_reactions,
        array[v_rx],
        to_jsonb(coalesce((v_reactions->>v_rx)::integer, 0) + 1),
        true
      );
    end if;
  end loop;

  insert into public.pebble_stats_and_viewers (drop_id, views_count, reactions, viewers, updated_at)
  values (
    p_drop_id,
    greatest(coalesce(v_views_count, 1), jsonb_array_length(v_updated)),
    v_reactions,
    v_updated,
    now()
  )
  on conflict (drop_id) do update
  set views_count = greatest(coalesce(pebble_stats_and_viewers.views_count, 1), jsonb_array_length(v_updated)),
      reactions = v_reactions,
      viewers = v_updated,
      updated_at = now();

  return coalesce(v_prev_reaction, '');
end;
$$;

-- RPCs: cross-campus Pebble comments & comment likes (bypasses stale auth.uid() RLS)
create or replace function public.fetch_pebble_comments_for_drop(
  p_drop_id text
)
returns setof public.pebble_comments
language sql
stable
security definer
set search_path = public
as $$
  select c.*
  from public.pebble_comments c
  where c.drop_id = trim(coalesce(p_drop_id, ''))
  order by c.created_at asc;
$$;

create or replace function public.add_pebble_comment(
  p_id text,
  p_campus_id text,
  p_drop_id text,
  p_author_id text,
  p_author_name text,
  p_author_handle text,
  p_author_avatar text,
  p_body text,
  p_reply_to_handle text default null
)
returns setof public.pebble_comments
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.pebble_comments (
    id, campus_id, drop_id, author_id, author_name, author_handle, author_avatar, body, reply_to_handle, liked_by
  )
  values (
    p_id,
    coalesce(nullif(trim(p_campus_id), ''), 'parul.edu'),
    p_drop_id,
    p_author_id,
    p_author_name,
    p_author_handle,
    p_author_avatar,
    p_body,
    p_reply_to_handle,
    '[]'::jsonb
  )
  on conflict (id) do nothing;

  return query
  select c.* from public.pebble_comments c where c.id = p_id;
end;
$$;

create or replace function public.toggle_pebble_comment_like(
  p_comment_id text,
  p_user_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_curr jsonb;
  v_next jsonb := '[]'::jsonb;
  v_elem text;
  v_found boolean := false;
begin
  select coalesce(liked_by, '[]'::jsonb) into v_curr
  from public.pebble_comments
  where id = p_comment_id;

  if v_curr is null then
    return null;
  end if;

  for v_elem in select jsonb_array_elements_text(v_curr)
  loop
    if v_elem = p_user_id then
      v_found := true;
    else
      v_next := v_next || to_jsonb(v_elem);
    end if;
  end loop;

  if not v_found then
    v_next := v_next || to_jsonb(p_user_id);
  end if;

  update public.pebble_comments
  set liked_by = v_next
  where id = p_comment_id;

  return v_next;
end;
$$;
