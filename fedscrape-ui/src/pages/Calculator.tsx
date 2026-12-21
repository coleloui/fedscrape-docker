import { useState, type ReactNode } from 'react'
import { TopBar } from '@/components/layout/TopBar'
import { Skeleton } from '@/components/ui/skeleton'
import { useLatestRates } from '@/hooks/useRates'
import { parseRateValue } from '@/lib/formatters'

const MORTGAGE_SPREAD = 1.75

const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})
const currencyWhole = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const fmt = (n: number) => (Number.isFinite(n) ? currency.format(n) : '—')
const fmtWhole = (n: number) =>
  Number.isFinite(n) ? currencyWhole.format(n) : '—'

/** Convert a text input value to a number (empty / invalid -> 0). */
function num(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** Round a rate to 2 decimals for display in an input. */
function rateStr(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2)
}

function monthlyPayment(
  principal: number,
  annualRate: number,
  years: number,
): number {
  const n = Math.round(years * 12)
  if (principal <= 0 || n <= 0) return 0
  const r = annualRate / 12 / 100
  if (r === 0) return principal / n
  const f = Math.pow(1 + r, n)
  return (principal * (r * f)) / (f - 1)
}

function formatDuration(months: number): string {
  const total = Math.ceil(months)
  if (total < 12) return `${total} month${total === 1 ? '' : 's'}`
  const y = Math.floor(total / 12)
  const m = total % 12
  const yPart = `${y} year${y === 1 ? '' : 's'}`
  return m === 0 ? yPart : `${yPart}, ${m} month${m === 1 ? '' : 's'}`
}

type TabId = 'mortgage' | 'savings' | 'refinance'
const TABS: { id: TabId; label: string }[] = [
  { id: 'mortgage', label: 'Mortgage' },
  { id: 'savings', label: 'Savings/CD' },
  { id: 'refinance', label: 'Refinance' },
]

const inputClass =
  'w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent-blue)]'

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string
  htmlFor: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className='flex flex-col gap-1'>
      <label htmlFor={htmlFor} className='text-[11px] text-[var(--text-muted)]'>
        {label}
      </label>
      {children}
      {hint && (
        <span className='text-[10px] text-[var(--text-muted)]'>{hint}</span>
      )}
    </div>
  )
}

function NumberInput({
  id,
  value,
  onChange,
  step = '1',
}: {
  id: string
  value: string
  onChange: (v: string) => void
  step?: string
}) {
  return (
    <input
      id={id}
      type='number'
      inputMode='decimal'
      min='0'
      step={step}
      value={value}
      onChange={e => onChange(e.target.value)}
      className={inputClass}
    />
  )
}

function SelectInput({
  id,
  value,
  onChange,
  options,
  suffix,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  options: number[]
  suffix: string
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={e => onChange(e.target.value)}
      className={inputClass}
    >
      {options.map(o => (
        <option key={o} value={o}>
          {o} {suffix}
        </option>
      ))}
    </select>
  )
}

function Result({
  label,
  value,
  tone,
}: {
  label: string
  value: ReactNode
  tone?: 'good' | 'bad' | 'neutral'
}) {
  const color =
    tone === 'good'
      ? 'var(--accent-green)'
      : tone === 'bad'
        ? 'var(--accent-red)'
        : 'var(--text-primary)'
  return (
    <div className='flex flex-col gap-1'>
      <span className='text-xs text-[var(--text-muted)]'>{label}</span>
      <span className='font-mono text-2xl font-semibold' style={{ color }}>
        {value}
      </span>
    </div>
  )
}

function signed(n: number, formatter: (n: number) => string): string {
  if (!Number.isFinite(n)) return '—'
  if (Math.abs(n) < 0.005) return formatter(0)
  return `${n > 0 ? '+' : '-'}${formatter(Math.abs(n))}`
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='glass-panel flex flex-col gap-4 p-5'>
      <h2 className='text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]'>
        {title}
      </h2>
      {children}
    </section>
  )
}

function MortgageTab({ treasury10y }: { treasury10y: number | null }) {
  const [loan, setLoan] = useState('400000')
  const [term, setTerm] = useState('30')
  const [rateOverride, setRateOverride] = useState<string | null>(null)
  const [compareOverride, setCompareOverride] = useState<string | null>(null)

  const marketRate = treasury10y != null ? treasury10y + MORTGAGE_SPREAD : null
  const rate = rateOverride ?? (marketRate != null ? rateStr(marketRate) : '')
  const compare =
    compareOverride ?? (marketRate != null ? rateStr(marketRate + 0.5) : '')

  const P = num(loan)
  const years = num(term)
  const n = years * 12
  const payCurrent = monthlyPayment(P, num(rate), years)
  const payCompare = monthlyPayment(P, num(compare), years)
  const intCurrent = payCurrent * n - P
  const intCompare = payCompare * n - P
  // Difference = comparison scenario relative to the current rate.
  const monthlyDiff = payCompare - payCurrent
  const interestDiff = intCompare - intCurrent
  // Positive diff means the comparison is more expensive (red).
  const tone = (d: number) =>
    Math.abs(d) < 0.005 ? 'neutral' : d > 0 ? 'bad' : 'good'

  return (
    <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
      <Panel title='Loan Details'>
        <Field label='Loan Amount ($)' htmlFor='m-loan'>
          <NumberInput
            id='m-loan'
            value={loan}
            onChange={setLoan}
            step='1000'
          />
        </Field>
        <Field label='Loan Term (years)' htmlFor='m-term'>
          <SelectInput
            id='m-term'
            value={term}
            onChange={setTerm}
            options={[15, 20, 30]}
            suffix='years'
          />
        </Field>
        <Field
          label='Current Market Rate (%)'
          htmlFor='m-rate'
          hint='Auto-filled: 10Y Treasury + 1.75%. Override anytime.'
        >
          <NumberInput
            id='m-rate'
            value={rate}
            onChange={setRateOverride}
            step='0.01'
          />
        </Field>
        <Field label='Comparison Rate (%)' htmlFor='m-compare'>
          <NumberInput
            id='m-compare'
            value={compare}
            onChange={setCompareOverride}
            step='0.01'
          />
        </Field>
      </Panel>

      <Panel title='Results'>
        <Result
          label='Monthly Payment at Current Rate'
          value={fmt(payCurrent)}
        />
        <Result
          label='Monthly Payment at Comparison Rate'
          value={fmt(payCompare)}
        />
        <Result
          label='Monthly Difference'
          value={signed(monthlyDiff, fmt)}
          tone={tone(monthlyDiff)}
        />
        <div className='grid grid-cols-2 gap-4'>
          <Result
            label='Total Interest (Current)'
            value={fmtWhole(intCurrent)}
          />
          <Result
            label='Total Interest (Comparison)'
            value={fmtWhole(intCompare)}
          />
        </div>
        <Result
          label='Total Interest Difference'
          value={signed(interestDiff, fmtWhole)}
          tone={tone(interestDiff)}
        />
      </Panel>
    </div>
  )
}

function SavingsTab({ tbill1y }: { tbill1y: number | null }) {
  const [principal, setPrincipal] = useState('10000')
  const [term, setTerm] = useState('12')
  const [apyOverride, setApyOverride] = useState<string | null>(null)

  const apy = apyOverride ?? (tbill1y != null ? rateStr(tbill1y) : '')
  const P = num(principal)
  const months = num(term)
  const interest = P * (num(apy) / 100) * (months / 12)
  const total = P + interest
  const monthly = months > 0 ? interest / months : 0

  return (
    <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
      <Panel title='Deposit Details'>
        <Field label='Principal ($)' htmlFor='s-principal'>
          <NumberInput
            id='s-principal'
            value={principal}
            onChange={setPrincipal}
            step='500'
          />
        </Field>
        <Field label='Term (months)' htmlFor='s-term'>
          <SelectInput
            id='s-term'
            value={term}
            onChange={setTerm}
            options={[3, 6, 12, 24, 36]}
            suffix='months'
          />
        </Field>
        <Field
          label='APY (%)'
          htmlFor='s-apy'
          hint='Auto-filled from the 1Y T-bill rate as a proxy. Override anytime.'
        >
          <NumberInput
            id='s-apy'
            value={apy}
            onChange={setApyOverride}
            step='0.01'
          />
        </Field>
      </Panel>

      <Panel title='Results'>
        <Result label='Interest Earned' value={fmt(interest)} tone='good' />
        <Result label='Total Value at Maturity' value={fmt(total)} />
        <Result label='Effective Monthly Earnings' value={fmt(monthly)} />
      </Panel>
    </div>
  )
}

function RefinanceTab({ treasury10y }: { treasury10y: number | null }) {
  const [balance, setBalance] = useState('300000')
  const [currentRate, setCurrentRate] = useState('6.50')
  const [years, setYears] = useState('25')
  const [newRateOverride, setNewRateOverride] = useState<string | null>(null)
  const [closing, setClosing] = useState('5000')

  const newRate =
    newRateOverride ??
    (treasury10y != null ? rateStr(treasury10y + MORTGAGE_SPREAD) : '')

  const B = num(balance)
  const yrs = num(years)
  const n = yrs * 12
  const costs = num(closing)
  const payCurrent = monthlyPayment(B, num(currentRate), yrs)
  const payNew = monthlyPayment(B, num(newRate), yrs)
  const savings = payCurrent - payNew
  const totalSaved = savings * n - costs

  let breakEven: string
  if (savings <= 0.005) breakEven = 'No break-even'
  else if (costs <= 0) breakEven = 'Immediate'
  else breakEven = formatDuration(costs / savings)

  const savingsTone =
    Math.abs(savings) < 0.005 ? 'neutral' : savings > 0 ? 'good' : 'bad'
  const totalTone =
    Math.abs(totalSaved) < 0.5 ? 'neutral' : totalSaved > 0 ? 'good' : 'bad'

  return (
    <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
      <Panel title='Loan Details'>
        <Field label='Current Loan Balance ($)' htmlFor='r-balance'>
          <NumberInput
            id='r-balance'
            value={balance}
            onChange={setBalance}
            step='1000'
          />
        </Field>
        <Field label='Current Rate (%)' htmlFor='r-current'>
          <NumberInput
            id='r-current'
            value={currentRate}
            onChange={setCurrentRate}
            step='0.01'
          />
        </Field>
        <Field label='Remaining Term (years)' htmlFor='r-years'>
          <NumberInput id='r-years' value={years} onChange={setYears} />
        </Field>
        <Field
          label='New Rate (%)'
          htmlFor='r-new'
          hint='Auto-filled: 10Y Treasury + 1.75%. Override anytime.'
        >
          <NumberInput
            id='r-new'
            value={newRate}
            onChange={setNewRateOverride}
            step='0.01'
          />
        </Field>
        <Field label='Estimated Closing Costs ($)' htmlFor='r-closing'>
          <NumberInput
            id='r-closing'
            value={closing}
            onChange={setClosing}
            step='500'
          />
        </Field>
      </Panel>

      <Panel title='Results'>
        <Result label='Current Monthly Payment' value={fmt(payCurrent)} />
        <Result label='New Monthly Payment' value={fmt(payNew)} />
        <Result
          label='Monthly Savings'
          value={signed(savings, fmt)}
          tone={savingsTone}
        />
        <Result label='Break-Even Point' value={breakEven} />
        <Result
          label='Total Savings Over Remaining Term'
          value={signed(totalSaved, fmtWhole)}
          tone={totalTone}
        />
      </Panel>
    </div>
  )
}

export function Calculator() {
  const [tab, setTab] = useState<TabId>('mortgage')
  const { data: latest, isLoading } = useLatestRates()

  const treasury10y = parseRateValue(latest?.treasury_10y)
  const tbill1y = parseRateValue(latest?.tbill_1y)

  return (
    <div className='min-h-screen rounded-none bg-[var(--bg-base)] pb-16 lg:pb-10'>
      <TopBar />

      <main className='mx-auto max-w-[1600px] px-4 py-6'>
        <h2 className='text-lg font-semibold text-[var(--text-primary)]'>
          Rate Impact Calculator
        </h2>
        <p className='mb-4 mt-1 text-xs text-[var(--text-secondary)]'>
          See what today&apos;s rates mean in your own dollars.
        </p>

        <div role='tablist' className='mb-4 flex flex-wrap gap-2'>
          {TABS.map(t => {
            const active = t.id === tab
            return (
              <button
                key={t.id}
                type='button'
                role='tab'
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className='rounded-md px-4 py-2 text-sm font-medium transition-colors hover:text-[var(--text-primary)]'
                style={{
                  background: active ? 'var(--accent-blue)' : 'transparent',
                  color: active ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {t.label}
              </button>
            )
          })}
        </div>

        {isLoading ? (
          <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
            <Skeleton className='h-80 w-full' />
            <Skeleton className='h-80 w-full' />
          </div>
        ) : (
          <div role='tabpanel'>
            {tab === 'mortgage' && <MortgageTab treasury10y={treasury10y} />}
            {tab === 'savings' && <SavingsTab tbill1y={tbill1y} />}
            {tab === 'refinance' && <RefinanceTab treasury10y={treasury10y} />}
          </div>
        )}
      </main>
    </div>
  )
}
