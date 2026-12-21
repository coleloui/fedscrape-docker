import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Bell, Check } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { queryKeys } from '@/lib/queryKeys'

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

interface Notification {
  id: number
  subscription_id: number | null
  headline: string
  detail: string
  read: boolean
  created_at: string
}

export function NotificationBell() {
  const { isAuthenticated, token } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey: queryKeys.notifications,
    queryFn: async () => {
      const resp = await fetch(`${API_BASE}/alerts/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!resp.ok) return []
      return resp.json()
    },
    enabled: isAuthenticated && !!token,
    refetchInterval: 60_000,
  })

  const unreadCount = notifications.filter(n => !n.read).length

  const markReadMutation = useMutation({
    mutationFn: async (id: number) => {
      await fetch(`${API_BASE}/alerts/notifications/${id}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  })

  const markAllMutation = useMutation({
    mutationFn: async () => {
      await fetch(`${API_BASE}/alerts/notifications/read-all`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  })

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  if (!isAuthenticated) return null

  return (
    <div ref={ref} className='relative'>
      <button
        onClick={() => setOpen(v => !v)}
        className='relative text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
        aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
      >
        <Bell className='size-4' />
        {unreadCount > 0 && (
          <span className='absolute -right-1 -top-1 flex size-3.5 items-center justify-center rounded-full bg-[var(--accent-red)] text-[9px] font-bold text-white'>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className='absolute right-0 top-full z-50 mt-2 w-80 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl'>
          <div className='flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2'>
            <span className='text-xs font-medium text-[var(--text-primary)]'>
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllMutation.mutate()}
                className='text-xs text-[var(--accent-blue)] transition-colors hover:underline'
              >
                Mark all read
              </button>
            )}
          </div>
          <div className='max-h-72 overflow-y-auto'>
            {notifications.length === 0 ? (
              <p className='px-3 py-6 text-center text-xs text-[var(--text-secondary)]'>
                No notifications yet.
              </p>
            ) : (
              notifications.map(n => (
                <div
                  key={n.id}
                  className={`flex gap-2 border-b border-[var(--border-subtle)]/30 px-3 py-2.5 ${
                    n.read ? 'opacity-60' : ''
                  }`}
                >
                  <div className='min-w-0 flex-1'>
                    <div className='text-xs font-medium text-[var(--text-primary)]'>
                      {n.headline}
                    </div>
                    <div className='mt-0.5 text-xs text-[var(--text-secondary)]'>
                      {n.detail}
                    </div>
                    <div className='mt-1 text-[10px] text-[var(--text-secondary)]'>
                      {new Date(n.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  {!n.read && (
                    <button
                      onClick={() => markReadMutation.mutate(n.id)}
                      className='shrink-0 self-start text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-green)]'
                      title='Mark as read'
                    >
                      <Check className='size-3.5' />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
