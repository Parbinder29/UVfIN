'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireManager } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { investorLoginSchema, investorSchema, uuidSchema } from '@/lib/validators'
import type { ActionResult } from '@/types'
import { caught, dbError, validationError } from './_shared'

function revalidate() {
  revalidatePath('/investments', 'layout')
  revalidatePath('/dashboard')
  revalidatePath('/audit-log')
}

export async function saveInvestor(id: unknown, input: unknown): Promise<ActionResult> {
  try {
    await requireManager()
    const parsed = investorSchema.safeParse(input)
    if (!parsed.success) return validationError(parsed.error)
    const supabase = await createClient()
    if (id == null) {
      const { error } = await supabase.from('investors').insert(parsed.data)
      if (error) return dbError(error)
    } else {
      const { data, error } = await supabase.from('investors').update(parsed.data).eq('id', uuidSchema.parse(id)).select('id')
      if (error) return dbError(error)
      if (!data?.length) return { ok: false, error: 'Investor not found.' }
    }
    revalidate()
    return { ok: true }
  } catch (e) {
    return caught(e)
  }
}

/** Investors are never deleted (contributions point at them); they are deactivated. */
export async function setInvestorActive(id: unknown, active: unknown): Promise<ActionResult> {
  try {
    await requireManager()
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('investors')
      .update({ is_active: z.boolean().parse(active) })
      .eq('id', uuidSchema.parse(id))
      .select('id')
    if (error) return dbError(error)
    if (!data?.length) return { ok: false, error: 'Investor not found.' }
    revalidate()
    return { ok: true }
  } catch (e) {
    return caught(e)
  }
}

/**
 * Create an investor's portal sign-in, or give it a new email/password.
 * The database function checks again that the caller is a finance manager,
 * and refuses any email that already belongs to a staff account.
 */
export async function saveInvestorLogin(investorId: unknown, input: unknown): Promise<ActionResult<'created' | 'reset'>> {
  try {
    await requireManager()
    const id = uuidSchema.parse(investorId)
    const parsed = investorLoginSchema.safeParse(input)
    if (!parsed.success) return validationError(parsed.error)
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('create_investor_login', {
      p_investor: id,
      p_email: parsed.data.email,
      p_password: parsed.data.password,
    })
    if (error) {
      console.error('investor login failed', error.code)
      if (error.code === '23505') {
        const msg = 'This email already has a sign-in. Use a different email.'
        return { ok: false, error: msg, fieldErrors: { email: [msg] } }
      }
      if (error.code === '22023') return { ok: false, error: 'Check the email and that the password meets every rule.' }
      if (error.code === 'PGRST202' || error.code === '42883') {
        return { ok: false, error: 'The database needs an update first. Run supabase/migrations/008_investor_portal.sql in the Supabase SQL Editor.' }
      }
      return dbError(error)
    }
    revalidate()
    return { ok: true, data: data === 'reset' ? 'reset' : 'created' }
  } catch (e) {
    return caught(e)
  }
}

/** Delete an investor's portal sign-in. Their contributions are kept. */
export async function removeInvestorLogin(investorId: unknown): Promise<ActionResult> {
  try {
    await requireManager()
    const supabase = await createClient()
    const { error } = await supabase.rpc('remove_investor_login', { p_investor: uuidSchema.parse(investorId) })
    if (error) return dbError(error)
    revalidate()
    return { ok: true }
  } catch (e) {
    return caught(e)
  }
}
