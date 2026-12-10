'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loginSchema, passwordCodeRequestSchema, setPasswordWithCodeSchema } from '@/lib/validators'
import type { ActionResult } from '@/types'

export async function login(input: unknown): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Enter your email and password.' }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) {
    // Never log the email or password. The code and status show up in the
    // Vercel function logs so a setup problem can be told apart from a typo.
    console.error('Login failed', { code: error.code, status: error.status, message: error.message })
    if (error.status === 429) return { ok: false, error: 'Too many attempts. Please wait a few minutes and try again.' }
    // Wrong email, wrong password and unconfirmed accounts all get the same
    // message so the form can't be used to discover accounts.
    if (error.code === 'invalid_credentials' || error.code === 'email_not_confirmed') {
      return { ok: false, error: 'Invalid email or password.' }
    }
    // Anything else (bad Supabase URL or key, email sign-in turned off,
    // Supabase unreachable) is a setup problem, the same for every account.
    return { ok: false, error: 'Sign-in is not working right now because of a setup problem. Please tell the administrator.' }
  }
  // Fixed destination: no user-controlled redirect target, so no open redirect.
  redirect('/dashboard')
}

export async function logout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

const CODE_SENT = 'If this email belongs to an investor, a code is on its way. It can take a minute; check spam too.'

/**
 * Investor self-service, step 1: email a sign-in code. Supabase only sends it
 * to an email that already has a sign-in, and a sign-in exists only for an
 * email a Finance Manager entered on an investor. The answer is the same
 * whether or not the email is known, so the form can't be used to find out
 * who is an investor.
 */
export async function sendPasswordCode(input: unknown): Promise<ActionResult<string>> {
  const parsed = passwordCodeRequestSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'Enter a valid email address.' }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({ email: parsed.data.email, options: { shouldCreateUser: false } })
  if (error) {
    console.error('Password code failed', { code: error.code, status: error.status })
    if (error.status === 429 || error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') {
      return { ok: false, error: 'Too many codes were requested. Please wait a few minutes and try again.' }
    }
    // Unknown email: Supabase refuses because new sign-ups are not allowed here.
    const unknownEmail = error.code === 'otp_disabled' || error.code === 'signup_disabled' || error.code === 'user_not_found'
    if (!unknownEmail) {
      return { ok: false, error: 'The code could not be sent because of a setup problem. Please tell the administrator.' }
    }
  }
  return { ok: true, data: CODE_SENT }
}

/**
 * Investor self-service, step 2: check the emailed code, then save the new
 * password. Only investor sign-ins can be set up here; anyone else is signed
 * out again.
 */
export async function setPasswordWithCode(input: unknown): Promise<ActionResult> {
  const parsed = setPasswordWithCodeSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]> }
  }
  const { email, code, password } = parsed.data
  const supabase = await createClient()

  const { error: verifyError } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  if (verifyError) {
    console.error('Code check failed', { code: verifyError.code, status: verifyError.status })
    if (verifyError.status === 429) return { ok: false, error: 'Too many attempts. Please wait a few minutes and try again.' }
    const msg = 'That code is wrong or has expired. Request a new one.'
    return { ok: false, error: msg, fieldErrors: { code: [msg] } }
  }

  const { data: investorId } = await supabase.rpc('my_investor_id')
  if (!investorId) {
    await supabase.auth.signOut()
    return { ok: false, error: 'This page is only for investors. Staff sign in on the normal sign-in page.' }
  }

  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    console.error('Password set failed', { code: error.code, status: error.status })
    if (error.code === 'same_password') {
      // Already their password: they are signed in, so just continue.
      redirect('/portal')
    }
    if (error.code === 'weak_password') return { ok: false, error: 'Supabase says this password is too weak. Try a longer one.' }
    return { ok: false, error: 'Your password could not be saved right now. Please try again.' }
  }
  // Any older session on another device ends.
  await supabase.auth.signOut({ scope: 'others' })
  redirect('/portal')
}
