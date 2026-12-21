import { Area, AreaChart, ResponsiveContainer } from 'recharts'
import { useLatestRates, useRateSeries } from '@/hooks/useRates'
import { formatDate, formatRate, parseRateValue } from '@/lib/formatters'
import { computeSpread, type RateDataPoint } from '@/lib/rateUtils'
import { Badge } from '@/components/ui/badge'
import { EmbedButton } from '@/components/dashboard/EmbedButton'
import type { RateSeriesEntry } from '@/types/rates'

function toSparklineData(data: RateSeriesEntry[] | undefined): RateDataPoint[] {
  if (!data) return []
  return data
    .map(({ date, value }) => ({ date, value: parseRateValue(value) }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// Decorative — the same 30-day trend is available as real numbers via the
// Historical Timeline panel, so this tiny chart is hidden from assistive
// tech rather than given its own accessible summary.
function MiniSparkline({ data }: { data: RateDataPoint[] }) {
  if (data.length === 0) return <div className='h-10' aria-hidden='true' />
  return (
    <div className='h-10' aria-hidden='true'>
      <ResponsiveContainer width='100%' height='100%'>
        <AreaChart
          data={data}
          margin={{ top: 2, right: 0, bottom: 0, left: 0 }}
        >
          <Area
            type='monotone'
            dataKey='value'
            stroke='var(--accent-blue)'
            strokeWidth={1.5}
            fill='var(--accent-blue)'
            fillOpacity={0.15}
            connectNulls
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

function RateCard({
  label,
  rateType,
  value,
  date,
  sparkline,
  badge,
}: {
  label: string
  rateType?: string
  value: number | null
  date: string | undefined
  sparkline: RateDataPoint[]
  badge?: { text: string; positive: boolean }
}) {
  return (
    <div className='glass-panel group flex flex-col gap-2 p-4'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-xs font-normal text-[var(--text-secondary)]'>
          {label}
        </h3>
        {rateType && (
          <div className='ml-auto opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100'>
            <EmbedButton
              embedType='rate'
              rateType={rateType}
              rateName={label}
            />
          </div>
        )}
        {badge && (
          <Badge
            variant='secondary'
            className='text-[10px] font-medium'
            style={{
              color: badge.positive
                ? 'var(--accent-green)'
                : 'var(--accent-red)',
              backgroundColor: badge.positive
                ? 'var(--accent-green-dim)'
                : 'var(--accent-red-dim)',
            }}
          >
            {badge.text}
          </Badge>
        )}
      </div>
      <p className='m-0 font-mono text-2xl font-semibold text-[var(--text-primary)]'>
        {formatRate(value)}
      </p>
      <p className='m-0 text-xs text-[var(--text-muted)]'>
        {date ? formatDate(date) : '—'}
      </p>
      <MiniSparkline data={sparkline} />
    </div>
  )
}

const SPARKLINE_LIMIT = 30

export function RateCardsRow() {
  const { data: latest } = useLatestRates()

  const ffr = useRateSeries('federal_funds', SPARKLINE_LIMIT)
  const y2 = useRateSeries('treasury_2y', SPARKLINE_LIMIT)
  const y10 = useRateSeries('treasury_10y', SPARKLINE_LIMIT)
  const y30 = useRateSeries('treasury_30y', SPARKLINE_LIMIT)
  const prime = useRateSeries('bank_prime_loan', SPARKLINE_LIMIT)

  const spreadSparkline = computeSpread(
    toSparklineData(y10.data?.data),
    toSparklineData(y2.data?.data),
  )

  const spreadValue =
    latest?.treasury_10y != null && latest?.treasury_2y != null
      ? (parseRateValue(latest.treasury_10y) ?? 0) -
        (parseRateValue(latest.treasury_2y) ?? 0)
      : null

  return (
    <section aria-labelledby='rate-cards-heading'>
      <h2 id='rate-cards-heading' className='sr-only'>
        Current Rates
      </h2>
      <div className='grid grid-cols-2 gap-3 lg:grid-cols-6'>
        <RateCard
          label='Federal Funds Rate'
          rateType='federal_funds'
          value={parseRateValue(latest?.federal_funds)}
          date={latest?.date}
          sparkline={toSparklineData(ffr.data?.data)}
        />
        <RateCard
          label='2-Year Treasury'
          rateType='treasury_2y'
          value={parseRateValue(latest?.treasury_2y)}
          date={latest?.date}
          sparkline={toSparklineData(y2.data?.data)}
        />
        <RateCard
          label='10-Year Treasury'
          rateType='treasury_10y'
          value={parseRateValue(latest?.treasury_10y)}
          date={latest?.date}
          sparkline={toSparklineData(y10.data?.data)}
        />
        <RateCard
          label='30-Year Treasury'
          rateType='treasury_30y'
          value={parseRateValue(latest?.treasury_30y)}
          date={latest?.date}
          sparkline={toSparklineData(y30.data?.data)}
        />
        <RateCard
          label='Bank Prime Loan'
          rateType='bank_prime_loan'
          value={parseRateValue(latest?.bank_prime_loan)}
          date={latest?.date}
          sparkline={toSparklineData(prime.data?.data)}
        />
        <RateCard
          label='10Y-2Y Spread'
          value={spreadValue}
          date={latest?.date}
          sparkline={spreadSparkline}
          badge={
            spreadValue != null
              ? {
                  text: spreadValue >= 0 ? 'Normal' : 'Inverted',
                  positive: spreadValue >= 0,
                }
              : undefined
          }
        />
      </div>
    </section>
  )
}
