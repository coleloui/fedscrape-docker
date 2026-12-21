import { useEffect, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'

export interface EmbedModalProps {
  isOpen: boolean
  onClose: () => void
  embedType: 'rate' | 'chart' | 'curve'
  rateType?: string // required for 'rate' and 'chart' types
  rateName?: string // human-readable label for the header
  days?: number // for chart type, default 30
}

const BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL || 'https://fed-scrape-api.up.railway.app'

const SIZES = {
  rate: {
    small: { w: 200, h: 120 },
    medium: { w: 280, h: 140 },
    large: { w: 360, h: 160 },
  },
  chart: {
    small: { w: 320, h: 200 },
    medium: { w: 420, h: 240 },
    large: { w: 560, h: 300 },
  },
  curve: {
    small: { w: 400, h: 240 },
    medium: { w: 500, h: 280 },
    large: { w: 640, h: 340 },
  },
} as const

type SizeKey = 'small' | 'medium' | 'large'
type Theme = 'dark' | 'light'

const SIZE_KEYS: SizeKey[] = ['small', 'medium', 'large']
const THEMES: Theme[] = ['dark', 'light']

function buildSrc(
  embedType: EmbedModalProps['embedType'],
  rateType: string | undefined,
  days: number,
  theme: Theme,
): string {
  const base = BASE_URL.replace(/\/$/, '')
  if (embedType === 'curve') return `${base}/embed/curve?theme=${theme}`
  if (embedType === 'chart') {
    return `${base}/embed/chart/${rateType ?? ''}?days=${days}&theme=${theme}`
  }
  return `${base}/embed/rate/${rateType ?? ''}?theme=${theme}`
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
}

function ToggleGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: T[]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div className='flex flex-col gap-1'>
      <span className='text-[11px] text-[var(--text-muted)]'>{label}</span>
      <div
        role='group'
        aria-label={label}
        className='flex overflow-hidden rounded-md border border-[var(--border-subtle)]'
      >
        {options.map(option => {
          const active = option === value
          return (
            <button
              key={option}
              type='button'
              aria-pressed={active}
              onClick={() => onChange(option)}
              className='cursor-pointer border-0 px-3 py-1 text-xs capitalize'
              style={{
                backgroundColor: active ? 'var(--accent-blue)' : 'transparent',
                color: active ? 'var(--bg-base)' : 'var(--text-secondary)',
              }}
            >
              {option}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function EmbedModal({
  isOpen,
  onClose,
  embedType,
  rateType,
  rateName,
  days = 30,
}: EmbedModalProps) {
  const [size, setSize] = useState<SizeKey>('medium')
  const [theme, setTheme] = useState<Theme>('dark')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  if (!isOpen) return null

  const { w, h } = SIZES[embedType][size]
  const src = buildSrc(embedType, rateType, days, theme)
  const title = `${rateName ?? 'Rates'} - FedRate`
  const snippet = `<iframe src="${escapeAttr(src)}" width="${w}" height="${h}" style="border:none;border-radius:8px" title="${escapeAttr(title)}"></iframe>`

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
    } catch {
      // Clipboard unavailable: the textarea is selectable as a fallback.
    }
  }

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4'
      style={{
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(6px)',
      }}
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-labelledby='embed-modal-title'
        className='glass-panel flex max-h-full w-full flex-col gap-4 overflow-y-auto p-4 sm:max-w-[500px]'
        style={{
          backgroundColor: 'var(--bg-elevated)',
          color: 'var(--text-primary)',
        }}
      >
        <div className='flex items-center justify-between gap-2'>
          <h2
            id='embed-modal-title'
            className='m-0 text-[14px] font-medium text-[var(--text-primary)]'
          >
            Embed{rateName ? ` — ${rateName}` : ''}
          </h2>
          <button
            type='button'
            onClick={onClose}
            aria-label='Close'
            className='flex h-6 w-6 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          >
            <X size={16} />
          </button>
        </div>

        <div
          className='flex items-center justify-center overflow-auto rounded-md border border-[var(--border-subtle)] p-3'
          style={{ backgroundColor: 'var(--bg-base)' }}
        >
          <iframe
            key={src}
            src={src}
            width={w}
            height={h}
            title={`Preview: ${title}`}
            style={{ border: 'none', borderRadius: 8, maxWidth: '100%' }}
          />
        </div>

        <div className='flex flex-wrap gap-4'>
          <ToggleGroup
            label='Size'
            options={SIZE_KEYS}
            value={size}
            onChange={setSize}
          />
          <ToggleGroup
            label='Theme'
            options={THEMES}
            value={theme}
            onChange={setTheme}
          />
        </div>

        <div className='flex flex-col gap-1'>
          <label
            htmlFor='embed-snippet'
            className='text-[11px] text-[var(--text-muted)]'
          >
            Embed code
          </label>
          <textarea
            id='embed-snippet'
            readOnly
            value={snippet}
            rows={4}
            onFocus={e => e.currentTarget.select()}
            className='w-full resize-none rounded-md border border-[var(--border-subtle)] p-2 font-mono text-[11px] leading-relaxed'
            style={{
              backgroundColor: 'var(--bg-base)',
              color: 'var(--text-secondary)',
            }}
          />
        </div>

        <button
          type='button'
          onClick={handleCopy}
          className='flex cursor-pointer items-center justify-center gap-2 rounded-md border-0 px-3 py-2 text-xs font-medium transition-colors'
          style={{
            backgroundColor: 'var(--accent-blue)',
            color: 'var(--bg-base)',
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span aria-live='polite'>{copied ? 'Copied!' : 'Copy'}</span>
        </button>
      </div>
    </div>
  )
}
