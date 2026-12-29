import { motion } from 'motion/react'
import { Flame } from 'lucide-react'
import { Link } from 'react-router'

import { buttonClass, PageHeader, Skeleton } from '../components/ui'
import { useStats } from '../lib/api'
import { cx } from '../lib/cx'
import { relativeTime } from '../lib/format'

export function StatsPage() {
  const { data, isLoading } = useStats()

  if (isLoading || !data) {
    return (
      <div className="grid gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[104px]" />
        ))}
      </div>
    )
  }

  const kpis = [
    { label: 'Current streak', value: `${data.streak}`, unit: data.streak === 1 ? 'day' : 'days', icon: <Flame className="size-4 text-warning" /> },
    { label: 'Longest streak', value: `${data.longestStreak}`, unit: 'days' },
    { label: 'Cards mastered', value: `${data.cardsMastered}`, unit: `of ${data.cardsTotal}` },
    { label: 'Time studied', value: `${data.minutes}`, unit: 'minutes' },
  ]

  const weeks: typeof data.days[] = []
  for (let i = 0; i < data.days.length; i += 7) weeks.push(data.days.slice(i, i + 7))
  const maxSessions = Math.max(1, ...data.days.map((d) => d.sessions))
  const deckTitles = new Map(data.decks.map((d) => [d.id, d.title]))
  const accuracyDays = data.days.slice(-28)

  return (
    <div>
      <PageHeader title="Progress" subtitle={`${data.sessions} study sessions on the record.`} />

      <div className="mt-6 grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="flex h-[112px] flex-col justify-between bg-surface p-4">
            <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-muted">
              {k.icon}
              {k.label}
            </p>
            <p className="font-serif text-[34px] font-semibold leading-none tabular-nums">
              {k.value} <span className="text-[12px] font-medium text-faint">{k.unit}</span>
            </p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <section className="border border-line bg-surface p-5">
          <div className="flex items-baseline justify-between border-b border-line pb-2">
            <h2 className="font-serif text-[18px] font-semibold">Activity</h2>
            <span className="text-[11.5px] text-faint">Last 12 weeks</span>
          </div>
          <div className="mt-4 grid grid-flow-col grid-rows-7 gap-1.5" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
            {weeks.map((week, wi) =>
              week.map((day, di) => (
                <motion.span
                  key={day.date}
                  title={`${day.date}: ${day.sessions} ${day.sessions === 1 ? 'session' : 'sessions'}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: (wi * 7 + di) * 0.004 }}
                  className="aspect-square rounded-[1px]"
                  style={{ background: day.sessions === 0 ? 'var(--color-surface-2)' : `color-mix(in srgb, var(--color-accent) ${32 + (day.sessions / maxSessions) * 68}%, var(--color-surface))` }}
                />
              )),
            )}
          </div>
        </section>

        <section className="border border-line bg-surface p-5">
          <div className="flex items-baseline justify-between border-b border-line pb-2">
            <h2 className="font-serif text-[18px] font-semibold">Accuracy</h2>
            <span className="text-[11.5px] text-faint">Last 4 weeks</span>
          </div>
          <div className="mt-4 flex h-[128px] items-end gap-1">
            {accuracyDays.map((d) => (
              <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={d.accuracy === null ? d.date : `${d.date}: ${d.accuracy}%`}>
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${d.accuracy ?? 4}%` }}
                  transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                  className={cx('rounded-[1px]', d.accuracy === null ? 'bg-surface-2' : d.accuracy >= 80 ? 'bg-success' : d.accuracy >= 50 ? 'bg-warning' : 'bg-danger')}
                />
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-3 border border-line bg-surface p-5">
        <div className="flex items-center justify-between gap-4 border-b border-line pb-2">
          <h2 className="font-serif text-[18px] font-semibold">Most missed</h2>
          {data.missed.length > 0 && (
            <Link to="/study/missed" className={buttonClass({ size: 'sm' })}>
              Practice these
            </Link>
          )}
        </div>
        <ul>
          {data.missed.map((card) => (
            <li key={card.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{card.term}</span>
                <Link to={`/decks/${card.deckId}`} className="text-[12px] text-muted hover:text-fg">
                  {deckTitles.get(card.deckId)}
                </Link>
              </span>
              <span className="shrink-0 text-right tabular-nums text-muted">
                Missed {card.progress.incorrect} of {card.progress.correct + card.progress.incorrect}
              </span>
            </li>
          ))}
          {data.missed.length === 0 && <li className="py-6 text-center text-[13px] text-muted">Cards you miss are listed here until you have mastered them.</li>}
        </ul>
      </section>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <section className="border border-line bg-surface p-5">
          <h2 className="border-b border-line pb-2 font-serif text-[18px] font-semibold">Decks</h2>
          <ul className="mt-1">
            {data.decks.map((d) => (
              <li key={d.id} className="border-b border-line py-2.5 last:border-b-0">
                <Link to={`/decks/${d.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-[13px]">
                  <span className="truncate font-semibold">{d.title}</span>
                  <span className="tabular-nums text-muted">{d.mastery}%</span>
                  <span className="col-span-2 h-[3px] bg-surface-2">
                    <motion.span className="block h-full" style={{ background: `hsl(${d.hue} 30% 42%)` }} initial={{ width: 0 }} animate={{ width: `${d.mastery}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                  </span>
                </Link>
              </li>
            ))}
            {data.decks.length === 0 && <li className="py-6 text-center text-[13px] text-muted">No decks yet</li>}
          </ul>
        </section>

        <section className="border border-line bg-surface p-5">
          <h2 className="border-b border-line pb-2 font-serif text-[18px] font-semibold">Recent sessions</h2>
          <ul>
            {data.recent.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-b-0">
                <span className={cx('size-1.5 shrink-0', s.accuracy >= 80 ? 'bg-success' : s.accuracy >= 50 ? 'bg-warning' : 'bg-danger')} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-semibold">{s.deckTitle ?? (s.mode === 'review' ? 'Mixed review' : 'Deck')}</span>
                  {s.mode !== 'review' && <span className="text-muted"> / {s.mode}</span>}
                </span>
                <span className="tabular-nums text-muted">{s.accuracy}%</span>
                <span className="w-16 text-right tabular-nums text-faint">{relativeTime(s.createdAt)}</span>
              </li>
            ))}
            {data.recent.length === 0 && <li className="py-6 text-center text-[13px] text-muted">No sessions yet</li>}
          </ul>
        </section>
      </div>
    </div>
  )
}
