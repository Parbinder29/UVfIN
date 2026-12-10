'use client'

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatCompactCurrency, formatMonth } from '@/lib/format'
import type { GrowthPoint } from '@/lib/interest'
import { ChartTooltip } from './ChartTooltip'

const axis = { stroke: 'var(--muted-foreground)', fontSize: 12, tickLine: false, axisLine: false } as const

function Empty({ className }: { className: string }) {
  return (
    <div className={className}>
      <p className="flex h-full items-center justify-center text-sm text-muted-foreground">No contributions yet</p>
    </div>
  )
}

/** What the money is worth (with interest) against what was put in, month by month. */
export function GrowthChart({ data }: { data: GrowthPoint[] }) {
  if (data.length === 0) return <Empty className="h-72" />
  return (
    <div className="h-72" role="img" aria-label="Area chart of the investment's value with interest compared with the amount invested, by month">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickFormatter={formatMonth} {...axis} />
          <YAxis tickFormatter={formatCompactCurrency} width={72} {...axis} />
          <Tooltip cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }} content={<ChartTooltip labelFormatter={formatMonth} />} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} formatter={(value) => <span className="text-foreground">{value}</span>} />
          <Area type="monotone" dataKey="value" name="Value with interest" stroke="var(--series-1)" strokeWidth={2} fill="var(--series-1)" fillOpacity={0.15} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
          <Area type="monotone" dataKey="principal" name="Amount invested" stroke="var(--series-2)" strokeWidth={2} fill="var(--series-2)" fillOpacity={0.08} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Money put in each month. */
export function MonthlyContributionsChart({ data }: { data: GrowthPoint[] }) {
  if (!data.some((d) => d.contributed)) return <Empty className="h-64" />
  return (
    <div className="h-64" role="img" aria-label="Bar chart of the amount invested each month">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" tickFormatter={formatMonth} {...axis} />
          <YAxis tickFormatter={formatCompactCurrency} width={72} {...axis} />
          <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.6 }} content={<ChartTooltip labelFormatter={formatMonth} />} />
          <Bar dataKey="contributed" name="Invested this month" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
