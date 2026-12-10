import { GrowthChart, MonthlyContributionsChart } from '@/components/charts/GrowthCharts'
import { GrowthSummary } from '@/components/investments/GrowthSummary'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireInvestor } from '@/lib/auth'
import { formatCurrency, formatDate } from '@/lib/format'
import { growthSeries, portfolio } from '@/lib/interest'
import { getInvestorPortal } from '@/lib/queries'

export const metadata = { title: 'My investments · UVfIN' }

export default async function PortalPage() {
  await requireInvestor()
  const me = await getInvestorPortal()
  if (!me) {
    return <EmptyState title="No investment record found" description="Please contact UVIN Group." />
  }
  const growth = portfolio(me.contributions, me.interest_rate)
  const series = growthSeries(me.contributions, me.interest_rate)
  const byId = new Map(me.contributions.map((c) => [c.id, c]))
  const newestFirst = [...growth.rows].reverse()

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${me.full_name}`}
        description={`Your money with UVIN Group grows at ${me.interest_rate}% a year, compounded monthly from the date of each contribution.`}
      />

      <GrowthSummary
        principal={growth.principal}
        current={growth.current}
        interest={growth.interest}
        rate={me.interest_rate}
        monthlyInterestNow={growth.monthlyInterestNow}
        count={me.contributions.length}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">How your money has grown</CardTitle>
            <CardDescription>Value with interest at the end of each month, against the amount you put in.</CardDescription>
          </CardHeader>
          <CardContent>
            <GrowthChart data={series} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">In 12 months</CardTitle>
            <CardDescription>If nothing more is added and the rate stays the same.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            <p className="text-2xl font-semibold tabular-nums">{formatCurrency(growth.inOneYear)}</p>
            <p className="text-sm text-muted-foreground">
              +{formatCurrency(growth.inOneYear - growth.current)} more interest
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invested each month</CardTitle>
        </CardHeader>
        <CardContent>
          <MonthlyContributionsChart data={series} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your contributions</CardTitle>
          <CardDescription>Each contribution earns interest from its own date. A month&rsquo;s interest is added once the full month has passed.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {newestFirst.length === 0 ? (
            <EmptyState title="No contributions yet" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Months</TableHead>
                  <TableHead className="text-right">Interest</TableHead>
                  <TableHead className="text-right">Value Today</TableHead>
                  <TableHead className="pr-6">Paid Via</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {newestFirst.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-6 whitespace-nowrap">{formatDate(r.date)}</TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">{formatCurrency(r.amount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.months}</TableCell>
                    <TableCell className="text-right tabular-nums whitespace-nowrap">{formatCurrency(r.interest)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">{formatCurrency(r.value)}</TableCell>
                    <TableCell className="pr-6">{byId.get(r.id)?.payment_method || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="pl-6">Total</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{formatCurrency(growth.principal)}</TableCell>
                  <TableCell />
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{formatCurrency(growth.interest)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{formatCurrency(growth.current)}</TableCell>
                  <TableCell className="pr-6" />
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Figures are calculated from the contributions UVIN Group has recorded for you. Questions? Contact UVIN Group.
      </p>
    </div>
  )
}
