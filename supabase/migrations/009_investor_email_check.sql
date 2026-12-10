-- 009: "Set your password" can tell an investor that their email is not on
-- the investor list, instead of a generic message.
--
-- Returns only true/false: whether this email has an investor sign-in. It is
-- callable before signing in (anon), so it does reveal whether an email is on
-- the investor list. That is the accepted trade-off for a clear message.
--
-- Run once in the Supabase SQL Editor, after 008. Safe to run again.

create or replace function public.investor_email_registered(p_email text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.investor_accounts
    where login_email = lower(trim(p_email))
  )
$$;

revoke execute on function public.investor_email_registered(text) from public;
grant execute on function public.investor_email_registered(text) to anon, authenticated;
