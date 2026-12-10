import { TIMEZONE } from '@/lib/env'
import { todayInTz } from '@/lib/dates'

/**
 * Growth of an investor's money: each contribution earns the investor's yearly
 * rate, compounded monthly, from the day it was made. Interest is credited
 * once a full month has passed (5 Jan → 5 Feb is one month), so
 *   value = amount × (1 + rate / 12) ^ full months
 */

export type Contribution = { id: string; amount: number; invested_at: string }

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** A timestamp's calendar date (YYYY-MM-DD) in the company time zone. */
export function localDate(iso: string, tz = TIMEZONE): string {
  return todayInTz(tz, new Date(iso))
}

/** Whole months from one date to another (YYYY-MM-DD). 31 Jan → 28 Feb counts as one. */
export function fullMonths(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  let months = (ty - fy) * 12 + (tm - fm)
  if (td < fd && td < lastDay(ty, tm)) months -= 1
  return Math.max(0, months)
}

export const monthlyRate = (annualPercent: number) => annualPercent / 100 / 12

/** Effective yearly growth of a rate compounded monthly, in % (12 → 12.68). */
export const effectiveAnnualRate = (annualPercent: number) => ((1 + monthlyRate(annualPercent)) ** 12 - 1) * 100

const round2 = (n: number) => Math.round(n * 100) / 100

export function valueOn(c: Contribution, annualPercent: number, on: string) {
  // A date in the future has 0 full months, so it is worth its amount.
  const months = fullMonths(localDate(c.invested_at), on)
  return { months, value: c.amount * (1 + monthlyRate(annualPercent)) ** months }
}

export function portfolio(contributions: Contribution[], annualPercent: number, today = todayInTz()) {
  const rows = contributions.map((c) => {
    const { months, value } = valueOn(c, annualPercent, today)
    return { ...c, date: localDate(c.invested_at), months, value: round2(value), interest: round2(value - c.amount) }
  })
  const principal = round2(rows.reduce((s, r) => s + r.amount, 0))
  const current = round2(rows.reduce((s, r) => s + r.value, 0))
  // If nothing more is added: value after another 12 months of compounding.
  const inOneYear = round2(current * (1 + monthlyRate(annualPercent)) ** 12)
  return { rows, principal, current, interest: round2(current - principal), inOneYear, monthlyInterestNow: round2(current * monthlyRate(annualPercent)) }
}

export type GrowthPoint = { month: string; principal: number; value: number; contributed: number }

/**
 * One point per month from the first contribution to this month: the money
 * put in so far, and what it was worth at the end of that month (or today,
 * for the current month).
 */
export function growthSeries(contributions: Contribution[], annualPercent: number, today = todayInTz()): GrowthPoint[] {
  if (contributions.length === 0) return []
  const dated = contributions.map((c) => ({ ...c, date: localDate(c.invested_at) }))
  const first = dated.reduce((min, c) => (c.date < min ? c.date : min), dated[0].date)
  let [y, m] = first.split('-').map(Number)
  const [ty, tm] = today.split('-').map(Number)
  const points: GrowthPoint[] = []
  while (y < ty || (y === ty && m <= tm)) {
    const month = `${y}-${pad(m)}`
    const end = y === ty && m === tm ? today : `${month}-${pad(lastDay(y, m))}`
    let principal = 0
    let value = 0
    let contributed = 0
    for (const c of dated) {
      if (c.date > end) continue
      principal += c.amount
      value += valueOn(c, annualPercent, end).value
      if (c.date.startsWith(month)) contributed += c.amount
    }
    points.push({ month, principal: round2(principal), value: round2(value), contributed: round2(contributed) })
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return points
}
