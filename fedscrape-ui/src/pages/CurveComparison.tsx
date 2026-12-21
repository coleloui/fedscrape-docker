import { Fragment, useState, useMemo } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { TopBar } from '@/components/layout/TopBar'
import { useLatestRates, useRateSnapshot } from '@/hooks/useRates'
import { AXIS_STYLE, GRID_STYLE } from '@/lib/chartConfig'
import { parseRateValue, formatDate } from '@/lib/formatters'
import type { RateResponse } from '@/types/rates'

interface Maturity {
  label: string
  field: keyof RateResponse
}

const MATURITIES: Maturity[] = [
  { label: '1M', field: 'treasury_1m' },
  { label: '3M', field: 'treasury_3m' },
  { label: '6M', field: 'treasury_6m' },
  { label: '1Y', field: 'treasury_1y' },
  { label: '2Y', field: 'treasury_2y' },
  { label: '3Y', field: 'treasury_3y' },
  { label: '5Y', field: 'treasury_5y' },
  { label: '7Y', field: 'treasury_7y' },
  { label: '10Y', field: 'treasury_10y' },
  { label: '20Y', field: 'treasury_20y' },
  { label: '30Y', field: 'treasury_30y' },
]

const COMPARE_COLORS = [
  'var(--chart-curve-compare-1)',
  'var(--chart-curve-compare-2)',
  'var(--chart-curve-compare-3)',
]

const MAX_COMPARISONS = 3

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function presetDates(): { label: string; date: string }[] {
  const now = new Date()
  const oneYearAgo = new Date(now)
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1)
  return [
    { label: '1 Year Ago', date: toISODate(oneYearAgo) },
    { label: 'Pre-COVID', date: '2020-01-15' },
    { label: '2022 Peak', date: '2022-10-20' },
    { label: 'Pre-Hike', date: '2022-01-14' },
  ]
}

function extractCurve(data: RateResponse | undefined) {
  if (!data) return null
  return MATURITIES.map(({ label, field }) => ({
    label,
    value: parseRateValue(data[field] as string | null | undefined),
  }))
}

function useComparisonSnapshots(dates: string[]) {
  const s0 = useRateSnapshot(dates[0] ?? '')
  const s1 = useRateSnapshot(dates[1] ?? '')
  const s2 = useRateSnapshot(dates[2] ?? '')
  return [s0, s1, s2] as const
}

export function CurveComparison() {
  const [compareDates, setCompareDates] = useState<string[]>([])
  const [dateInput, setDateInput] = useState('')

  const { data: latest } = useLatestRates()
  const snapshots = useComparisonSnapshots(compareDates)

  const addDate = (date: string) => {
    if (
      !date ||
      compareDates.includes(date) ||
      compareDates.length >= MAX_COMPARISONS
    )
      return
    setCompareDates(prev => [...prev, date])
  }

  const removeDate = (date: string) => {
    setCompareDates(prev => prev.filter(d => d !== date))
  }

  const handleAddClick = () => {
    if (dateInput) {
      addDate(dateInput)
      setDateInput('')
    }
  }

  const currentCurve = extractCurve(latest)

  const comparisonCurves = compareDates.map((date, i) => ({
    date,
    curve: extractCurve(snapshots[i]?.data),
    isLoading: snapshots[i]?.isLoading ?? false,
  }))

  const chartData = useMemo(() => {
    return MATURITIES.map(({ label }, idx) => {
      const point: Record<string, string | number | null> = { maturity: label }
      point['Today'] = currentCurve?.[idx]?.value ?? null
      comparisonCurves.forEach(({ date, curve }) => {
        point[date] = curve?.[idx]?.value ?? null
      })
      return point
    })
  }, [currentCurve, comparisonCurves])

  const presets = presetDates()

  return (
    <div className='min-h-screen bg-[var(--bg-base)]'>
      <TopBar />
      <main className='mx-auto max-w-[1600px] space-y-6 p-4'>
        <section className='glass-panel space-y-4 p-6'>
          <h2 className='text-lg font-semibold text-[var(--text-primary)]'>
            Yield Curve Comparison
          </h2>
          <p className='text-sm text-[var(--text-secondary)]'>
            Overlay Treasury yield curves from different dates to see how the
            term structure has shifted over time.
          </p>

          <div className='flex flex-wrap items-end gap-3'>
            <div className='flex flex-col gap-1'>
              <label
                htmlFor='compare-date'
                className='text-xs text-[var(--text-secondary)]'
              >
                Compare date
              </label>
              <div className='flex gap-2'>
                <input
                  id='compare-date'
                  type='date'
                  value={dateInput}
                  onChange={e => setDateInput(e.target.value)}
                  max={toISODate(new Date())}
                  className='rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]'
                />
                <button
                  onClick={handleAddClick}
                  disabled={
                    !dateInput || compareDates.length >= MAX_COMPARISONS
                  }
                  className='rounded-md bg-[var(--accent-blue)] px-4 py-1.5 text-sm font-medium text-white transition-opacity disabled:opacity-40'
                >
                  Add
                </button>
              </div>
            </div>

            <div className='flex flex-wrap gap-2'>
              {presets.map(({ label, date }) => (
                <button
                  key={date}
                  onClick={() => addDate(date)}
                  disabled={
                    compareDates.includes(date) ||
                    compareDates.length >= MAX_COMPARISONS
                  }
                  className='rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--text-primary)] disabled:opacity-40'
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {compareDates.length > 0 && (
            <div className='flex flex-wrap gap-2'>
              {compareDates.map((date, i) => (
                <span
                  key={date}
                  className='inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs'
                  style={{ color: COMPARE_COLORS[i] }}
                >
                  {formatDate(date)}
                  <button
                    onClick={() => removeDate(date)}
                    className='ml-0.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
                    aria-label={`Remove ${date}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        <section className='glass-panel p-6'>
          <h3 className='mb-4 text-sm font-medium text-[var(--text-primary)]'>
            Yield Curves
            {latest ? ` — Today: ${formatDate(latest.date)}` : ''}
          </h3>
          <ResponsiveContainer width='100%' height={400}>
            <LineChart
              data={chartData}
              margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
            >
              <CartesianGrid {...GRID_STYLE} />
              <XAxis dataKey='maturity' {...AXIS_STYLE} />
              <YAxis
                tickFormatter={(v: number) => `${v}%`}
                domain={['auto', 'auto']}
                {...AXIS_STYLE}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  return (
                    <div className='rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs shadow-lg'>
                      <div className='mb-1 font-medium text-[var(--text-primary)]'>
                        {label}
                      </div>
                      {payload.map(entry => (
                        <div
                          key={entry.dataKey as string}
                          className='flex items-center gap-2'
                        >
                          <span
                            className='inline-block size-2 rounded-full'
                            style={{ backgroundColor: entry.color }}
                          />
                          <span className='text-[var(--text-secondary)]'>
                            {entry.dataKey === 'Today'
                              ? 'Today'
                              : formatDate(entry.dataKey as string)}
                            :
                          </span>
                          <span className='font-mono text-[var(--text-primary)]'>
                            {entry.value != null
                              ? `${Number(entry.value).toFixed(2)}%`
                              : 'n/a'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                }}
              />
              <Legend
                formatter={(value: string) =>
                  value === 'Today' ? 'Today' : formatDate(value)
                }
                wrapperStyle={{ fontSize: 12, color: 'var(--text-secondary)' }}
              />
              <Line
                type='monotone'
                dataKey='Today'
                stroke='var(--chart-line)'
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--chart-line)' }}
                activeDot={{ r: 5 }}
                connectNulls
              />
              {compareDates.map((date, i) => (
                <Line
                  key={date}
                  type='monotone'
                  dataKey={date}
                  stroke={COMPARE_COLORS[i]}
                  strokeWidth={2}
                  strokeDasharray='6 3'
                  dot={{ r: 3, fill: COMPARE_COLORS[i] }}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </section>

        {compareDates.length > 0 && (
          <section className='glass-panel overflow-x-auto p-6'>
            <h3 className='mb-4 text-sm font-medium text-[var(--text-primary)]'>
              Rate Comparison
            </h3>
            <table className='w-full text-left text-sm'>
              <thead>
                <tr className='border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]'>
                  <th className='pb-2 pr-4 font-medium'>Maturity</th>
                  <th className='pb-2 pr-4 font-medium'>Today</th>
                  {comparisonCurves.map(({ date }, i) => (
                    <th
                      key={`${date}-header`}
                      colSpan={2}
                      className='pb-2 pr-4 font-medium'
                    >
                      <span style={{ color: COMPARE_COLORS[i] }}>
                        {formatDate(date)}
                      </span>
                    </th>
                  ))}
                </tr>
                <tr className='border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]'>
                  <th className='pb-2 pr-4' />
                  <th className='pb-2 pr-4' />
                  {comparisonCurves.map(({ date }) => (
                    <Fragment key={date}>
                      <th className='pb-2 pr-4 font-normal'>Rate</th>
                      <th className='pb-2 pr-4 font-normal'>Δ bps</th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MATURITIES.map(({ label }, idx) => {
                  const todayVal = currentCurve?.[idx]?.value
                  return (
                    <tr
                      key={label}
                      className='border-b border-[var(--border-subtle)]/30'
                    >
                      <td className='py-2 pr-4 font-mono text-[var(--text-primary)]'>
                        {label}
                      </td>
                      <td className='py-2 pr-4 font-mono text-[var(--text-primary)]'>
                        {todayVal != null ? `${todayVal.toFixed(2)}%` : 'n/a'}
                      </td>
                      {comparisonCurves.map(({ date, curve, isLoading }) => {
                        const compVal = curve?.[idx]?.value
                        const delta =
                          todayVal != null && compVal != null
                            ? Math.round((todayVal - compVal) * 100)
                            : null
                        return (
                          <DeltaCells
                            key={`${date}-${label}`}
                            compVal={compVal}
                            delta={delta}
                            isLoading={isLoading}
                          />
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  )
}

function DeltaCells({
  compVal,
  delta,
  isLoading,
}: {
  compVal: number | null | undefined
  delta: number | null
  isLoading: boolean
}) {
  return (
    <>
      <td className='py-2 pr-4 font-mono text-[var(--text-secondary)]'>
        {isLoading ? '...' : compVal != null ? `${compVal.toFixed(2)}%` : 'n/a'}
      </td>
      <td className='py-2 pr-4 font-mono'>
        {delta != null ? (
          <span
            style={{
              color:
                delta > 0
                  ? 'var(--accent-red)'
                  : delta < 0
                    ? 'var(--accent-green)'
                    : 'var(--text-secondary)',
            }}
          >
            {delta > 0 ? '+' : ''}
            {delta}
          </span>
        ) : (
          <span className='text-[var(--text-secondary)]'>—</span>
        )}
      </td>
    </>
  )
}
