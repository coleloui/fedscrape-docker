import {
  TrendingUp,
  Trophy,
  Target,
  ArrowLeftRight,
  Repeat,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useNotableMoves } from '@/hooks/useRates'
import type { NotableEvent } from '@/types/rates'

const TYPE_ICONS = {
  large_move: TrendingUp,
  period_extreme: Trophy,
  round_cross: Target,
  spread_event: ArrowLeftRight,
  streak: Repeat,
} as const

const SEVERITY_STYLES: Record<
  NotableEvent['severity'],
  { color: string; background: string }
> = {
  high: { color: 'var(--accent-red)', background: 'var(--accent-red-dim)' },
  medium: {
    color: 'var(--accent-blue)',
    background: 'color-mix(in srgb, var(--accent-blue) 12%, transparent)',
  },
  low: { color: 'var(--text-muted)', background: 'var(--bg-elevated)' },
}

function EventPill({ event }: { event: NotableEvent }) {
  const Icon = TYPE_ICONS[event.type]
  const style = SEVERITY_STYLES[event.severity]

  return (
    <span
      title={event.detail}
      className='inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium'
      style={{ color: style.color, backgroundColor: style.background }}
    >
      <Icon className='size-3.5 shrink-0' aria-hidden='true' />
      {event.headline}
    </span>
  )
}

export function NotableMoves() {
  const { data, isLoading, isError } = useNotableMoves()

  if (isError) return null

  return (
    <section
      aria-label='Notable moves'
      className='glass-panel mt-4 flex flex-wrap items-center gap-2 px-4 py-2.5'
    >
      <span className='text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]'>
        Notable
      </span>
      {isLoading ? (
        <Skeleton className='h-6 w-48' />
      ) : data && data.events.length > 0 ? (
        data.events.map((event, i) => (
          <EventPill
            key={`${event.type}-${event.rate_type ?? 'spread'}-${i}`}
            event={event}
          />
        ))
      ) : (
        <span className='text-xs text-[var(--text-muted)]'>
          No notable moves today
        </span>
      )}
    </section>
  )
}
