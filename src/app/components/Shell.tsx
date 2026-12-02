import { BarChart3, BookOpen, Compass, Flame, Sparkles } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router'

import { BRAND, TRACK } from '../../shared/types'
import { useMe } from '../lib/api'
import { cx } from '../lib/cx'
import { Avatar } from './ui'

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cx('inline-flex items-center gap-2.5', className)}>
      <span className="grid size-8 place-items-center rounded-[3px] border border-fg bg-surface">
        <span className="flex flex-col items-start gap-[3px]">
          <span className="h-[2px] w-2 bg-accent" />
          <span className="h-[2px] w-3.5 bg-accent" />
          <span className="h-[2px] w-5 bg-accent" />
        </span>
      </span>
      <span className="font-serif text-[21px] font-semibold leading-none tracking-[-0.02em]">{BRAND}</span>
    </Link>
  )
}

const NAV = [
  { to: '/', label: 'Library', icon: BookOpen, end: true },
  { to: '/guide', label: 'Guide', icon: Compass, end: false },
  { to: '/tutor', label: 'Tutor', icon: Sparkles, end: false },
  { to: '/stats', label: 'Progress', icon: BarChart3, end: false },
]

const navLink = 'group flex items-center rounded-[4px] px-2 text-[14px] font-medium transition-colors'

function NavItems({ compact = false }: { compact?: boolean }) {
  return (
    <>
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cx(navLink, compact ? 'h-12 flex-col justify-center gap-1 px-0 text-[10.5px]' : 'h-10 gap-3', isActive ? 'text-fg' : 'text-muted hover:bg-surface-2/60 hover:text-fg')
          }
        >
          {({ isActive }) => (
            <>
              <Icon className={cx('size-[17px] shrink-0', isActive ? 'text-accent' : 'text-faint group-hover:text-muted')} />
              <span className={cx(compact ? 'leading-none' : 'px-0.5', isActive && 'highlight')}>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </>
  )
}

function Streak({ value }: { value: number }) {
  return (
    <Link
      to="/stats"
      className="inline-flex items-center gap-1.5 rounded-[3px] border border-line-strong bg-surface px-2 py-1 text-[12px] font-semibold tabular-nums text-fg transition-colors hover:border-fg"
      title={`${value} day streak`}
    >
      <Flame className="size-3.5 text-warning" />
      {value}
      <span className="font-medium text-muted">day{value === 1 ? '' : 's'}</span>
    </Link>
  )
}

export function Shell() {
  const { data: me } = useMe()
  const name = me?.user.name ?? me?.user.email ?? 'You'

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line px-5 py-6 lg:flex">
        <Logo />
        <p className="mt-1.5 pl-[42px] text-[11.5px] font-medium text-faint">{TRACK}</p>

        <nav className="mt-9 flex flex-col gap-0.5" aria-label="Sections">
          <NavItems />
        </nav>

        <div className="mt-auto border-t border-line pt-4">
          {me && me.streak > 0 && <Streak value={me.streak} />}
          <Link to="/settings" className="mt-3 flex items-center gap-2.5 rounded-[4px] p-1 transition-colors hover:bg-surface-2/60">
            {me && <Avatar name={name} hue={250} src={me.user.picture} size={30} />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{name}</span>
              <span className="block truncate text-[11.5px] text-faint">Settings</span>
            </span>
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/95 px-5 backdrop-blur lg:hidden">
          <Logo />
          <div className="flex items-center gap-1.5">
            {me && me.streak > 0 && <Streak value={me.streak} />}
            <NavLink to="/settings" aria-label="Settings" className="grid size-10 place-items-center">
              {me && <Avatar name={name} hue={250} src={me.user.picture} size={30} />}
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1180px] flex-1 px-5 pb-28 pt-7 sm:px-8 lg:px-12 lg:pb-16 lg:pt-11">
          <Outlet />
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 lg:hidden" aria-label="Sections">
        <NavItems compact />
      </nav>
    </div>
  )
}

/** Full-screen frame for study modes: a slim header with a way out. */
export function StudyFrame({ title, progress, onExit, children, right }: { title: string; progress?: number; onExit: () => void; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[980px] items-center gap-4 px-5 sm:px-8">
          <button type="button" onClick={onExit} className="inline-flex h-8 items-center gap-1.5 text-[13px] font-semibold text-muted transition-colors hover:text-fg">
            <span aria-hidden>←</span>
            Exit
          </button>
          <p className="min-w-0 flex-1 truncate text-center font-serif text-[15px] font-semibold">{title}</p>
          <div className="flex min-w-[64px] justify-end">{right}</div>
        </div>
        {progress !== undefined && (
          <div className="mx-auto h-[2px] max-w-[980px] bg-raised" role="progressbar" aria-label="Session progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-accent transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-[980px] flex-1 flex-col px-5 py-7 sm:px-8 sm:py-9">{children}</main>
    </div>
  )
}
