import { useState } from 'react'
import { Code } from 'lucide-react'
import { EmbedModal } from '@/components/dashboard/EmbedModal'

interface EmbedButtonProps {
  embedType: 'rate' | 'chart' | 'curve'
  rateType?: string
  rateName?: string
  days?: number
}

export function EmbedButton({
  embedType,
  rateType,
  rateName,
  days,
}: EmbedButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type='button'
        onClick={() => setOpen(true)}
        aria-label={`Embed ${rateName ?? 'widget'}`}
        title='Embed'
        className='flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 text-[var(--text-muted)] opacity-60 transition-opacity hover:bg-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:opacity-100'
      >
        <Code size={14} />
      </button>
      <EmbedModal
        isOpen={open}
        onClose={() => setOpen(false)}
        embedType={embedType}
        rateType={rateType}
        rateName={rateName}
        days={days}
      />
    </>
  )
}
