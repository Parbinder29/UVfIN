import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Mail, Phone } from 'lucide-react'
import { GrowthChart } from '@/components/charts/GrowthCharts'
import { GrowthSummary } from '@/components/investments/GrowthSummary'
import { InvestorLoginCard } from '@/components/investments/InvestorLoginCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageHeader } from '@/components/shared/PageHeader'
import { AddInvestmentButton, InvestmentRowActions, InvestorRowActions } from '@/components/tables/InvestmentControls'
import { PaginationBar } from '@/components/tables/PaginationBar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getProfileNames, requireUserWith } from '@/lib/auth'
import { formatCurrency, formatDateTime } from '@/lib/format'
import { parseListParams } from '@/lib/list-params'
import { portfolio, growthSeries } from '@/lib/interest'
import { INVESTMENT_SORTS, getInvestments, getInvestorContributions, getInvestorLoginStatus, getInvestorSummary } from '@/lib/queries'
import { uuidSchema } from '@/lib/validators'

export const metadata = { title: 'Investor · UVfIN' }

export default async function InvestorDetailPage(props: PageProps<'/investments/investors/[id]'>) {
  const { id } = await props.params
  if (!uuidSchema.safeParse(id).success) notFound()

  const filters = { ...parseListParams(await props.searchParams, { sortable: INVESTMENT_SORTS, defaultSort: 'date' }), investor: id }
  const [user, [investor, { rows, count }, names, contributions, loginStatus]] = await requireUserWith(
    Promise.all([
      getInvestorSummary(id),
      getInvestments(filters, { page: filters.page }),
      getProfileNames(),
      getInvestorContributions(id),
      getInvestorLoginStatus(id),
    ])
  )
  if (!investor) notFound()
  const growth = portfolio(contributions, investor.interest_rate)
  const series = growthSeries(contributions, investor.interest_rate)
  const valueById = new Map(growth.rows.map((r) => [r.id, r]))
  const isManager = user.profile.role === 'finance_manager'
  const self = [{ id: investor.id, full_name: investor.full_name, is_active: investor.is_active }]

  return (
    <div className="space-y-4">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/investments/investors">
          <ArrowLeft />
          All investors
        </Link>
      </Button>
      <PageHeader title={investor.full_name} description={`Contributions grow at ${investor.interest_rate}% a year, compounded monthly.`}>
        {isManager && investor.is_active && <AddInvestmentButton investors={self} defaultInvestorId={investor.id} />}
        {isManager && <InvestorRowActions investor={investor} />}
      </PageHeader>

      <GrowthSummary
        principal={growth.principal}
        current={growth.current}
        interest={growth.interest}
        rate={investor.interest_rate}
        monthlyInterestNow={growth.monthlyInterestNow}
        count={investor.contribution_count}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span>{investor.is_active ? <Badge className="bg-accent text-accent-foreground">Active</Badge> : <Badge variant="outline">Inactive</Badge>}</span>
        <span className="flex items-center gap-2"><Mail className="size-4" aria-label="Email" />{investor.email || '—'}</span>
        <span className="flex items-center gap-2"><Phone className="size-4" aria-label="Phone" />{investor.phone || '—'}</span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Growth</CardTitle>
        </CardHeader>
        <CardContent>
          <GrowthChart data={series} />
        </CardContent>
      </Card>

      {isManager && (
        <InvestorLoginCard investorId={investor.id} investorName={investor.full_name} investorEmail={investor.email} status={loginStatus} />
      )}
      {investor.notes && <p className="rounded-lg border bg-card p-4 text-sm whitespace-pre-wrap text-muted-foreground">{investor.notes}</p>}

      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <EmptyState title="No contributions yet" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date & Time</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Value Today</TableHead>
                <TableHead>Payment Method</TableHead>
                <TableHead>Reference No</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead>Added By</TableHead>
                {isManager && <TableHead><span className="sr-only">Actions</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{formatDateTime(r.invested_at)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">{formatCurrency(r.amount)}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {formatCurrency(valueById.get(r.id)?.value ?? r.amount)}
                    <span className="block text-xs text-muted-foreground">{valueById.get(r.id)?.months ?? 0} mo</span>
                  </TableCell>
                  <TableCell>{r.payment_method || '—'}</TableCell>
                  <TableCell>{r.reference_no || '—'}</TableCell>
                  <TableCell className="max-w-64 truncate text-muted-foreground" title={r.notes ?? ''}>{r.notes || '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{names[r.created_by] ?? '—'}</TableCell>
                  {isManager && (
                    <TableCell className="text-right">
                      <InvestmentRowActions investment={r} investors={self} investorName={investor.full_name} />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <PaginationBar page={filters.page} count={count} />
    </div>
  )
}
