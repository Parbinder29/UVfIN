import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/types'

export interface CurrentUser {
  id: string
  email: string
  profile: Profile | null
}

/**
 * The signed-in user and their profile. The session token's signature and
 * expiry are verified (getClaims), which with Supabase's asymmetric signing
 * keys happens here without a round trip to Supabase Auth. Cached per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims
  if (!claims?.sub) return null

  const profileQuery = (cols: string) => supabase.from('profiles').select(cols).eq('id', claims.sub).maybeSingle()
  const first = await profileQuery('id, full_name, role, designation')
  // Before migration 006 there is no designation column; don't lock everyone out.
  const { data: profile } = first.error?.code === '42703' ? await profileQuery('id, full_name, role') : first

  return {
    id: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : '',
    profile: profile ? ({ designation: null, ...(profile as object) } as Profile) : null,
  }
})

/**
 * The investor linked to the signed-in login, if any. Investor logins have no
 * profile, so they can never pass requireUser(). Null before migration 008.
 */
export const getMyInvestorId = cache(async (): Promise<string | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('my_investor_id')
  return error ? null : ((data as string | null) ?? null)
})

/** For staff pages: signed in with a profile, otherwise redirect. Investors go to their portal. */
export async function requireUser() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (!user.profile) redirect((await getMyInvestorId()) ? '/portal' : '/no-access')
  return { ...user, profile: user.profile }
}

/** For the investor portal: signed in as an investor, otherwise redirect. Staff go to the dashboard. */
export async function requireInvestor() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  if (user.profile) redirect('/dashboard')
  if (!(await getMyInvestorId())) redirect('/no-access')
  return user
}

/**
 * requireUser(), with the page's data loading at the same time instead of
 * after it (RLS guards the data either way). A redirect to /login or
 * /no-access still wins over any error from the data.
 */
export async function requireUserWith<T>(data: Promise<T>) {
  data.catch(() => {})
  const user = await requireUser()
  return [user, await data] as const
}

export class AuthError extends Error {}

/**
 * For server actions that write data. Throws unless the caller is a finance
 * manager. RLS enforces the same rule in the database; this is the second lock.
 */
export async function requireManager() {
  const user = await getCurrentUser()
  if (!user?.profile) throw new AuthError('You are not signed in.')
  if (user.profile.role !== 'finance_manager') throw new AuthError('Only finance managers can make changes.')
  return { ...user, profile: user.profile }
}

/** For actions on your own account (e.g. changing your password): staff or investor. */
export async function requireSignedIn() {
  const user = await getCurrentUser()
  if (!user) throw new AuthError('You are not signed in.')
  if (!user.profile && !(await getMyInvestorId())) throw new AuthError('Your account has no access.')
  return user
}

/** For server actions that only read (e.g. CSV export). */
export async function requireReader() {
  const user = await getCurrentUser()
  if (!user?.profile) throw new AuthError('You are not signed in.')
  return { ...user, profile: user.profile }
}

/** Map of profile id to name, for "Added By" / "Who" columns. Only 3 rows exist. */
export const getProfileNames = cache(async (): Promise<Record<string, string>> => {
  const supabase = await createClient()
  const { data } = await supabase.from('profiles').select('id, full_name').limit(100)
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name]))
})
