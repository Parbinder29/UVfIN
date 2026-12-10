-- 008: Investor portal.
--
-- Investors can sign in with their own email and password and see ONLY their
-- own contributions and how they have grown. Nothing else changes for the
-- existing Finance Manager / Director users.
--
-- How access stays separated:
--   * An investor login has NO row in public.profiles. Every existing policy
--     (has_finance_access, is_finance_manager) needs a profile, so an investor
--     login can read nothing from the finance tables, exactly like a user with
--     no access today.
--   * The link between a login and an investor lives in investor_accounts,
--     which only these functions can write.
--   * An investor reads their own figures through investor_portal(), which
--     returns only the investor linked to auth.uid().
--   * Saving an investor with an email prepares a sign-in with no password.
--     The investor sets their own password in the app after proving they own
--     that email with a code sent to it. A Finance Manager can also set one
--     directly (create_investor_login). The app never uses the service_role key.
--
-- Run once in the Supabase SQL Editor. Safe to run again.

-- ---------------------------------------------------------------------------
-- 1. Interest rate for each investor (% per year, compounded monthly).
-- ---------------------------------------------------------------------------
alter table public.investors add column if not exists interest_rate numeric(5,2) not null default 12;
alter table public.investors drop constraint if exists investors_interest_rate_range;
alter table public.investors add constraint investors_interest_rate_range check (interest_rate >= 0 and interest_rate <= 100);

-- ---------------------------------------------------------------------------
-- 2. Which sign-in belongs to which investor (one login per investor).
-- ---------------------------------------------------------------------------
create table if not exists public.investor_accounts (
  investor_id uuid primary key references public.investors(id),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  login_email text not null check (char_length(login_email) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.investor_accounts enable row level security;
drop policy if exists "read investor accounts: finance users" on public.investor_accounts;
create policy "read investor accounts: finance users" on public.investor_accounts
  for select to authenticated using (public.has_finance_access());
-- Read-only through the API; only the functions below write it.
revoke all on public.investor_accounts from anon, authenticated;
grant select on public.investor_accounts to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Investor list now carries the rate and the login (if any).
--    New columns go at the end so CREATE OR REPLACE works.
-- ---------------------------------------------------------------------------
create or replace view public.investor_summary
with (security_invoker = true) as
select
  i.id, i.full_name, i.email, i.phone, i.notes, i.is_active,
  i.created_by, i.created_at, i.updated_at,
  coalesce(sum(inv.amount) filter (where not inv.is_deleted), 0)::numeric(14,2) as total_invested,
  count(inv.id) filter (where not inv.is_deleted)::int as contribution_count,
  max(inv.invested_at) filter (where not inv.is_deleted) as last_invested_at,
  i.interest_rate,
  (select a.login_email from public.investor_accounts a where a.investor_id = i.id) as login_email
from public.investors i
left join public.investments inv on inv.investor_id = i.id
group by i.id;

revoke all on public.investor_summary from anon;
grant select on public.investor_summary to authenticated;


-- ---------------------------------------------------------------------------
-- 4. Sign-ins follow the investor's email.
--    When a Finance Manager saves an investor with an email, a sign-in is
--    prepared for that email WITHOUT a password. The investor then opens
--    "Set your password" in the app, receives a code at that email, and
--    chooses their own password. Nobody else can: the code only goes to the
--    address the manager entered.
--    An email that already belongs to another account (a staff member or
--    another investor) is never touched; that investor just gets no sign-in.
-- ---------------------------------------------------------------------------

-- Internal: a new email sign-in. No password if p_password is null.
create or replace function public._create_auth_user(p_email text, p_name text, p_password text default null)
returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := gen_random_uuid();
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', p_email,
    case when p_password is null then '' else extensions.crypt(p_password, extensions.gen_salt('bf')) end,
    now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), now(), now(),
    '', '', '', ''
  );
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    v_uid::text, v_uid,
    jsonb_build_object('sub', v_uid::text, 'email', p_email, 'email_verified', true),
    'email', now(), now(), now()
  );
  return v_uid;
end $$;

-- Internal: make the investor's sign-in match their email.
create or replace function public.ensure_investor_login(p_investor uuid)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text;
  v_name text;
  v_uid uuid;
  v_linked text;
  v_used boolean;
begin
  select nullif(lower(trim(email)), ''), full_name into v_email, v_name from public.investors where id = p_investor;
  if v_name is null then
    return;
  end if;
  select user_id, login_email into v_uid, v_linked from public.investor_accounts where investor_id = p_investor;

  if v_uid is not null then
    if v_email is null then
      -- Email removed: a sign-in that was never used goes too. One that has
      -- been used stays until a manager removes it.
      select coalesce(encrypted_password, '') <> '' or last_sign_in_at is not null into v_used from auth.users where id = v_uid;
      if not coalesce(v_used, false) then
        delete from auth.users where id = v_uid;
      end if;
      return;
    end if;
    if v_email = v_linked or exists (select 1 from auth.users where lower(email) = v_email and id <> v_uid) then
      return;
    end if;
    update auth.users set email = v_email, updated_at = now() where id = v_uid;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_email), updated_at = now()
      where user_id = v_uid and provider = 'email';
    delete from auth.sessions where user_id = v_uid;
    update public.investor_accounts set login_email = v_email, updated_at = now() where investor_id = p_investor;
    return;
  end if;

  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or exists (select 1 from auth.users where lower(email) = v_email) then
    return;
  end if;
  v_uid := public._create_auth_user(v_email, v_name);
  insert into public.investor_accounts (investor_id, user_id, login_email) values (p_investor, v_uid, v_email);
end $$;

create or replace function public.investor_login_sync()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.ensure_investor_login(new.id);
  return null;
end $$;

-- Only when the email really changes, so editing other details never
-- re-creates a sign-in a manager removed.
drop trigger if exists investor_login_sync on public.investors;
drop trigger if exists investor_login_sync_insert on public.investors;
drop trigger if exists investor_login_sync_update on public.investors;
create trigger investor_login_sync_insert
  after insert on public.investors
  for each row execute function public.investor_login_sync();
create trigger investor_login_sync_update
  after update of email on public.investors
  for each row when (old.email is distinct from new.email)
  execute function public.investor_login_sync();

-- Investors that already have an email get a sign-in ready now.
select public.ensure_investor_login(id) from public.investors where email is not null;

-- ---------------------------------------------------------------------------
-- 5. Finance Manager backup: set an investor's sign-in email and password
--    directly (for someone who can't use the emailed code, or to reset it).
--    The email becomes the investor's email too. Never touches an account
--    that is not this investor's sign-in.
-- ---------------------------------------------------------------------------
create or replace function public.create_investor_login(p_investor uuid, p_email text, p_password text)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_uid uuid;
  v_linked_email text;
  v_had_password boolean;
begin
  if not public.is_finance_manager() then
    raise exception 'Only finance managers can manage investor logins' using errcode = '42501';
  end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200 then
    raise exception 'Invalid login email' using errcode = '22023';
  end if;
  if p_password is null or char_length(p_password) < 12 or char_length(p_password) > 72
     or p_password !~ '[a-z]' or p_password !~ '[A-Z]' or p_password !~ '[0-9]' or p_password !~ '[^A-Za-z0-9]' then
    raise exception 'Weak password' using errcode = '22023';
  end if;
  if not exists (select 1 from public.investors where id = p_investor) then
    raise exception 'Investor not found' using errcode = '23503';
  end if;

  select user_id, login_email into v_uid, v_linked_email from public.investor_accounts where investor_id = p_investor;
  -- The email must not belong to anyone else (staff or another investor).
  if exists (select 1 from auth.users where lower(email) = v_email and id is distinct from v_uid) then
    raise exception 'Login email already in use' using errcode = '23505';
  end if;
  select coalesce(encrypted_password, '') <> '' into v_had_password from auth.users where id = v_uid;

  -- Saving the email on the investor creates or moves the sign-in (trigger above).
  update public.investors set email = v_email where id = p_investor and email is distinct from v_email;
  perform public.ensure_investor_login(p_investor);
  select user_id into v_uid from public.investor_accounts where investor_id = p_investor;
  if v_uid is null then
    raise exception 'Login email already in use' using errcode = '23505';
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        updated_at = now()
    where id = v_uid;
  -- A new password ends every session the investor had open.
  delete from auth.sessions where user_id = v_uid;

  -- Audit trail (never the password).
  insert into public.audit_log(table_name, record_id, action, old_data, new_data, changed_by)
  values ('investors', p_investor, 'UPDATE',
          jsonb_build_object('portal_login', v_linked_email),
          jsonb_build_object('portal_login', v_email, 'portal_password', case when coalesce(v_had_password, false) then 'reset by manager' else 'set by manager' end),
          auth.uid());
  return case when coalesce(v_had_password, false) then 'reset' else 'created' end;
end $$;

-- For the investor's page: is the sign-in ready, used, or blocked?
create or replace function public.investor_login_status(p_investor uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.has_finance_access() then null else (
    select jsonb_build_object(
      'login_email', a.login_email,
      'has_password', coalesce(u.encrypted_password, '') <> '',
      'last_sign_in_at', u.last_sign_in_at,
      'email_taken', a.user_id is null and i.email is not null
                     and exists (select 1 from auth.users x where lower(x.email) = lower(trim(i.email)))
    )
    from public.investors i
    left join public.investor_accounts a on a.investor_id = i.id
    left join auth.users u on u.id = a.user_id
    where i.id = p_investor
  ) end
$$;

-- ---------------------------------------------------------------------------
-- 6. Remove an investor's login. Their contributions are kept.
-- ---------------------------------------------------------------------------
create or replace function public.remove_investor_login(p_investor uuid)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid;
  v_email text;
begin
  if not public.is_finance_manager() then
    raise exception 'Only finance managers can manage investor logins' using errcode = '42501';
  end if;
  select user_id, login_email into v_uid, v_email from public.investor_accounts where investor_id = p_investor;
  if v_uid is null then
    return;
  end if;
  -- Safety net: never delete an account that has staff access.
  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'This login also has staff access and was not removed' using errcode = '42501';
  end if;
  delete from auth.users where id = v_uid; -- cascades to the link, identities and sessions
  insert into public.audit_log(table_name, record_id, action, old_data, new_data, changed_by)
  values ('investors', p_investor, 'UPDATE', jsonb_build_object('portal_login', v_email), jsonb_build_object('portal_login', null), auth.uid());
end $$;

-- ---------------------------------------------------------------------------
-- 7. What a signed-in investor may see: their own record only.
-- ---------------------------------------------------------------------------
create or replace function public.my_investor_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select investor_id from public.investor_accounts where user_id = auth.uid()
$$;

create or replace function public.investor_portal()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', i.id,
    'full_name', i.full_name,
    'interest_rate', i.interest_rate,
    'is_active', i.is_active,
    'since', i.created_at,
    'contributions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id,
        'amount', x.amount,
        'invested_at', x.invested_at,
        'payment_method', x.payment_method,
        'reference_no', x.reference_no
      ) order by x.invested_at)
      from public.investments x
      where x.investor_id = i.id and not x.is_deleted
    ), '[]'::jsonb)
  )
  from public.investor_accounts a
  join public.investors i on i.id = a.investor_id
  where a.user_id = auth.uid()
$$;

revoke execute on function public.create_investor_login(uuid, text, text) from public, anon;
revoke execute on function public.remove_investor_login(uuid) from public, anon;
revoke execute on function public.my_investor_id() from public, anon;
revoke execute on function public.investor_portal() from public, anon;
revoke execute on function public.investor_login_status(uuid) from public, anon;
grant execute on function public.investor_login_status(uuid) to authenticated;
-- Internal helpers: not callable through the API at all.
revoke execute on function public._create_auth_user(text, text, text) from public, anon, authenticated;
revoke execute on function public.ensure_investor_login(uuid) from public, anon, authenticated;
revoke execute on function public.investor_login_sync() from public, anon, authenticated;
grant execute on function public.create_investor_login(uuid, text, text) to authenticated;
grant execute on function public.remove_investor_login(uuid) to authenticated;
grant execute on function public.my_investor_id() to authenticated;
grant execute on function public.investor_portal() to authenticated;
