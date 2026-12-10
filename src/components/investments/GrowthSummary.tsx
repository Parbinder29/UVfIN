import { Card, CardContent } from '@/components/ui/card'
import { formatCurrency } from '@/lib/format'
import { effectiveAnnualRate } from '@/lib/interest'

function Stat({ label, value, hint, emphasis }: { label: string; value: string; hint?: string; emphasis?: boolean }) {
  return (
    <Card className="py-4">
      <CardContent className="px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={emphasis ? 'mt-1 text-2xl font-semibold tabular-nums' : 'mt-1 text-lg font-semibold tabular-nums'}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
}

const pct = (n: number) => `${Number(n.toFixed(2))}%`

/** Principal, value with interest, interest earned and rate: the same figures for managers and investors. */
export function GrowthSummary({
  principal,
  current,
  interest,
  rate,
  monthlyInterestNow,
  count,
}: {
  principal: number
  current: number
  interest: number
  rate: number
  monthlyInterestNow: number
  count: number
}) {
  const growth = principal > 0 ? (interest / principal) * 100 : 0
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Principal (amount invested)" value={formatCurrency(principal)} hint={`${count} contribution${count === 1 ? '' : 's'}`} />
      <Stat label="Current value with interest" value={formatCurrency(current)} hint="As of today" emphasis />
      <Stat label="Interest earned" value={formatCurrency(interest)} hint={`+${pct(growth)} on the principal`} />
      <Stat
        label="Interest rate"
        value={`${pct(rate)} per year`}
        hint={`Compounded monthly (${pct(effectiveAnnualRate(rate))} a year). About ${formatCurrency(monthlyInterestNow)} next month.`}
      />
    </div>
  )
}
