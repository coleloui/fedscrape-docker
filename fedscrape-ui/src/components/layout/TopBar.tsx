import { format } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { NotificationBell } from '@/components/layout/NotificationBell'

export function TopBar() {
  const { isAuthenticated, user, login, logout } = useAuth()

  return (
    <header className='glass-panel rounded-none! sticky top-0 z-40 border-x-0 border-t-0'>
      <div className='mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-3'>
        <h1 className='font-mono text-sm font-semibold text-[var(--text-primary)]'>
          <a href='/'>FedRate</a>
        </h1>

        <div className='flex items-center gap-2 text-xs text-[var(--text-secondary)]'>
          <span aria-hidden='true' className='relative flex size-2'>
            <span className='absolute inline-flex size-full animate-ping rounded-full bg-[var(--accent-green)] opacity-75' />
            <span className='relative inline-flex size-2 rounded-full bg-[var(--accent-green)]' />
          </span>
          <span>
            <span className='sr-only'>Data feed status: </span>
            Live
          </span>
          <span className='hidden sm:inline'>
            · {format(new Date(), 'MMM d, yyyy')}
          </span>
        </div>

        <a
          href='/calculator'
          className='ml-auto text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
        >
          Calculator
        </a>

        <a
          href='/curve'
          className='text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
        >
          Curve
        </a>

        <a
          href='/alerts'
          className='text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
        >
          Alerts
        </a>

        <NotificationBell />

        {isAuthenticated ? (
          <button
            onClick={logout}
            className='flex items-center gap-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
          >
            {user?.avatar_url && (
              <img
                src={user.avatar_url}
                alt=''
                className='size-5 rounded-full'
              />
            )}
            <span className='hidden sm:inline'>{user?.name ?? 'Account'}</span>
          </button>
        ) : (
          <button
            onClick={() => login('google')}
            className='text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]'
          >
            Sign in
          </button>
        )}

        <a
          href='https://ko-fi.com/fedrate'
          target='_blank'
          rel='noopener noreferrer'
          className='whitespace-nowrap rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-sm text-[var(--text-secondary)] transition-colors duration-200 hover:border-[var(--accent-blue)] hover:text-[var(--text-primary)]'
        >
          ☕<span className='hidden sm:inline'> Support</span>
        </a>
      </div>
    </header>
  )
}
