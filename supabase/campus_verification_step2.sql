-- ============================================================================
-- ble;p Additive Migration (Step 2): Auto-Restrict Unverified Campus Reports
-- + Admin Approve & Permanent Email Ban RPCs
-- SAFE: Does NOT alter any existing feed/social RLS policies.
-- Run AFTER campus_invites_and_bans.sql in the Supabase SQL Editor.
-- ============================================================================

-- 1. Trigger: auto-restrict unverified invite-code users after 2 unique 'not_from_campus' reports
create or replace function public.auto_restrict_unverified_campus_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_id text := trim(coalesce(new.target_author_id, ''));
  v_unique_reporters integer := 0;
begin
  if new.reason <> 'not_from_campus' or v_target_id = '' then
    return new;
  end if;

  select count(distinct reporter_id)
  into v_unique_reporters
  from public.content_reports
  where target_author_id = v_target_id
    and reason = 'not_from_campus'
    and status in ('open', 'reviewed');

  if v_unique_reporters >= 2 then
    -- Only auto-restrict unverified invite-code accounts; verified .ac.in / ID-approved users are protected
    update public.profiles
    set
      account_status = 'restricted',
      updated_at = now()
    where id = v_target_id
      and campus_verified = false
      and account_status = 'active';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_auto_restrict_not_from_campus on public.content_reports;
create trigger trg_auto_restrict_not_from_campus
  after insert on public.content_reports
  for each row
  execute function public.auto_restrict_unverified_campus_user();

-- 2. Admin RPC: Approve student ID verification (marks campus_verified = true & reactivates)
create or replace function public.admin_approve_campus_verification(p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := trim(coalesce(p_user_id, ''));
begin
  if not public.is_blep_admin() then
    raise exception 'Admin access required';
  end if;
  if v_uid = '' then
    return jsonb_build_object('success', false, 'error', 'Missing user id');
  end if;

  update public.profiles
  set
    account_status = 'active',
    campus_verified = true,
    updated_at = now()
  where id = v_uid;

  update public.identity_appeals
  set status = 'approved'
  where user_id = v_uid
    and status = 'pending';

  return jsonb_build_object('success', true, 'user_id', v_uid);
end;
$$;

grant execute on function public.admin_approve_campus_verification(text) to authenticated;

-- 3. Admin RPC: Permanently suspend user & ban canonical email forever
create or replace function public.admin_ban_email_and_suspend(
  p_user_id text,
  p_reason text default 'Permanently banned: failed campus verification'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := trim(coalesce(p_user_id, ''));
  v_email text;
  v_canonical text;
begin
  if not public.is_blep_admin() then
    raise exception 'Admin access required';
  end if;
  if v_uid = '' then
    return jsonb_build_object('success', false, 'error', 'Missing user id');
  end if;

  update public.profiles
  set
    account_status = 'suspended',
    updated_at = now()
  where id = v_uid;

  update public.identity_appeals
  set status = 'rejected'
  where user_id = v_uid
    and status = 'pending';

  select u.email into v_email
  from auth.users u
  where u.id::text = v_uid;

  if v_email is not null then
    v_canonical := public.normalize_canonical_email(v_email);
    insert into public.banned_emails (email_canonical, raw_email, reason, banned_by)
    values (v_canonical, lower(trim(v_email)), p_reason, auth.uid()::text)
    on conflict (email_canonical) do update
      set reason = excluded.reason,
          banned_by = excluded.banned_by;
  end if;

  return jsonb_build_object(
    'success', true,
    'user_id', v_uid,
    'banned_email', v_canonical
  );
end;
$$;

grant execute on function public.admin_ban_email_and_suspend(text, text) to authenticated;
