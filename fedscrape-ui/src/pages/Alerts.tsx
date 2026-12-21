import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Bell, Trash2, ToggleLeft, ToggleRight } from 'lucide-react'
import { TopBar } from '@/components/layout/TopBar'
import { useAuth } from '@/contexts/AuthContext'
import { queryKeys } from '@/lib/queryKeys'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

const RATE_OPTIONS = [
  { value: 'federal_funds', label: 'Federal Funds' },
  { value: 'treasury_2y', label: 'Treasury 2Y' },
  { value: 'treasury_5y', label: 'Treasury 5Y' },
  { value: 'treasury_10y', label: 'Treasury 10Y' },
  { value: 'treasury_30y', label: 'Treasury 30Y' },
  { value: 'bank_prime_loan', label: 'Bank Prime Loan' },
  { value: 'spread:treasury_10y:treasury_2y', label: '10Y-2Y Spread' },
]

const CONDITION_OPTIONS = [
  { value: 'above', label: 'Goes Above' },
  { value: 'below', label: 'Goes Below' },
  { value: 'crosses', label: 'Crosses' },
]

interface Subscription {
  id: number
  rate_type: string
  condition: string
  threshold: number
  webhook_url: string | null
  active: boolean
}

function rateLabel(value: string): string {
  const opt = RATE_OPTIONS.find(o => o.value === value)
  if (opt) return opt.label
  return value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function conditionLabel(value: string): string {
  const opt = CONDITION_OPTIONS.find(o => o.value === value)
  return opt?.label ?? value
}

export function Alerts() {
  const { isAuthenticated, isLoading: authLoading, login, token } = useAuth()

  if (authLoading) {
    return (
      <div className='min-h-screen bg-[var(--bg-base)]'>
        <TopBar />
        <main className='mx-auto max-w-[1600px] p-4'>
          <div className='glass-panel p-8 text-center text-sm text-[var(--text-secondary)]'>
            Loading...
          </div>
        </main>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className='min-h-screen bg-[var(--bg-base)]'>
        <TopBar />
        <main className='mx-auto max-w-[1600px] p-4'>
          <LoginPrompt login={login} />
        </main>
      </div>
    )
  }

  return (
    <div className='min-h-screen bg-[var(--bg-base)]'>
      <TopBar />
      <main className='mx-auto max-w-[1600px] space-y-6 p-4'>
        <CreateAlertForm token={token!} />
        <SubscriptionList token={token!} />
      </main>
    </div>
  )
}

function LoginPrompt({ login }: { login: (p: 'google' | 'github') => void }) {
  return (
    <section className='glass-panel mx-auto max-w-md space-y-6 p-8 text-center'>
      <Bell className='mx-auto size-10 text-[var(--text-secondary)]' />
      <h2 className='text-lg font-semibold text-[var(--text-primary)]'>
        Sign in for Rate Alerts
      </h2>
      <p className='text-sm text-[var(--text-secondary)]'>
        Get notified when rates cross your thresholds — via in-app notifications
        or webhooks.
      </p>
      <div className='flex flex-col gap-3'>
        <button
          onClick={() => login('google')}
          className='flex items-center justify-center gap-2 rounded-md border border-[var(--border-subtle)] bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50'
        >
          <svg className='size-4' viewBox='0 0 24 24'>
            <path
              d='M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z'
              fill='#4285F4'
            />
            <path
              d='M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z'
              fill='#34A853'
            />
            <path
              d='M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z'
              fill='#FBBC05'
            />
            <path
              d='M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z'
              fill='#EA4335'
            />
          </svg>
          Continue with Google
        </button>
        <button
          onClick={() => login('github')}
          className='flex items-center justify-center gap-2 rounded-md bg-[#24292f] px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90'
        >
          <svg className='size-4' viewBox='0 0 24 24' fill='currentColor'>
            <path d='M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z' />
          </svg>
          Continue with GitHub
        </button>
      </div>
    </section>
  )
}

function CreateAlertForm({ token }: { token: string }) {
  const queryClient = useQueryClient()
  const [rateType, setRateType] = useState(RATE_OPTIONS[0].value)
  const [condition, setCondition] = useState(CONDITION_OPTIONS[0].value)
  const [threshold, setThreshold] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')

  const mutation = useMutation({
    mutationFn: async () => {
      const resp = await fetch(`${API_BASE}/alerts/subscriptions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rate_type: rateType,
          condition,
          threshold: parseFloat(threshold),
          webhook_url: webhookUrl || null,
        }),
      })
      if (!resp.ok) throw new Error('Failed to create alert')
      return resp.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.subscriptions })
      setThreshold('')
      setWebhookUrl('')
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!threshold) return
    mutation.mutate()
  }

  return (
    <section className='glass-panel space-y-4 p-6'>
      <h2 className='text-lg font-semibold text-[var(--text-primary)]'>
        Create Alert
      </h2>
      <p className='text-sm text-[var(--text-secondary)]'>
        Get notified when a rate crosses your threshold.
      </p>
      <form onSubmit={handleSubmit} className='flex flex-wrap items-end gap-3'>
        <div className='flex flex-col gap-1'>
          <label
            htmlFor='alert-rate'
            className='text-xs text-[var(--text-secondary)]'
          >
            Rate
          </label>
          <select
            id='alert-rate'
            value={rateType}
            onChange={e => setRateType(e.target.value)}
            className='rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]'
          >
            {RATE_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className='flex flex-col gap-1'>
          <label
            htmlFor='alert-condition'
            className='text-xs text-[var(--text-secondary)]'
          >
            Condition
          </label>
          <select
            id='alert-condition'
            value={condition}
            onChange={e => setCondition(e.target.value)}
            className='rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]'
          >
            {CONDITION_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className='flex flex-col gap-1'>
          <label
            htmlFor='alert-threshold'
            className='text-xs text-[var(--text-secondary)]'
          >
            Threshold (%)
          </label>
          <input
            id='alert-threshold'
            type='number'
            step='0.01'
            value={threshold}
            onChange={e => setThreshold(e.target.value)}
            placeholder='4.50'
            required
            className='w-28 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]'
          />
        </div>
        <div className='flex flex-col gap-1'>
          <label
            htmlFor='alert-webhook'
            className='text-xs text-[var(--text-secondary)]'
          >
            Webhook URL (optional)
          </label>
          <input
            id='alert-webhook'
            type='url'
            value={webhookUrl}
            onChange={e => setWebhookUrl(e.target.value)}
            placeholder='https://...'
            className='w-56 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-blue)]'
          />
        </div>
        <button
          type='submit'
          disabled={!threshold || mutation.isPending}
          className='rounded-md bg-[var(--accent-blue)] px-4 py-1.5 text-sm font-medium text-white transition-opacity disabled:opacity-40'
        >
          {mutation.isPending ? 'Creating...' : 'Create Alert'}
        </button>
      </form>
    </section>
  )
}

function SubscriptionList({ token }: { token: string }) {
  const queryClient = useQueryClient()

  const { data: subs = [], isLoading } = useQuery<Subscription[]>({
    queryKey: queryKeys.subscriptions,
    queryFn: async () => {
      const resp = await fetch(`${API_BASE}/alerts/subscriptions`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!resp.ok) throw new Error('Failed to load subscriptions')
      return resp.json()
    },
  })

  const toggleMutation = useMutation({
    mutationFn: async (id: number) => {
      const resp = await fetch(
        `${API_BASE}/alerts/subscriptions/${id}/toggle`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        },
      )
      if (!resp.ok) throw new Error('Toggle failed')
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.subscriptions }),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const resp = await fetch(`${API_BASE}/alerts/subscriptions/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!resp.ok) throw new Error('Delete failed')
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.subscriptions }),
  })

  return (
    <section className='glass-panel space-y-4 p-6'>
      <h2 className='text-lg font-semibold text-[var(--text-primary)]'>
        Your Alerts
      </h2>
      {isLoading ? (
        <p className='text-sm text-[var(--text-secondary)]'>Loading...</p>
      ) : subs.length === 0 ? (
        <p className='text-sm text-[var(--text-secondary)]'>
          No alerts yet — create one above.
        </p>
      ) : (
        <div className='space-y-2'>
          {subs.map(sub => (
            <div
              key={sub.id}
              className='flex items-center gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3'
            >
              <div className='flex-1 space-y-0.5'>
                <div className='text-sm font-medium text-[var(--text-primary)]'>
                  {rateLabel(sub.rate_type)}{' '}
                  <span className='text-[var(--text-secondary)]'>
                    {conditionLabel(sub.condition)} {sub.threshold.toFixed(2)}%
                  </span>
                </div>
                {sub.webhook_url && (
                  <div
                    className='max-w-xs truncate text-xs text-[var(--text-secondary)]'
                    title={sub.webhook_url}
                  >
                    Webhook: {sub.webhook_url}
                  </div>
                )}
              </div>
              <button
                onClick={() => toggleMutation.mutate(sub.id)}
                className='text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
                title={sub.active ? 'Pause alert' : 'Resume alert'}
              >
                {sub.active ? (
                  <ToggleRight className='size-5 text-[var(--accent-green)]' />
                ) : (
                  <ToggleLeft className='size-5' />
                )}
              </button>
              <button
                onClick={() => deleteMutation.mutate(sub.id)}
                className='text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-red)]'
                title='Delete alert'
              >
                <Trash2 className='size-4' />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
