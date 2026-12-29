import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'

import type { Deck } from '../../shared/types'
import { relativeTime } from '../lib/format'

/** One line in the library ledger. */
export function DeckRow({ deck }: { deck: Deck }) {
  const due = deck.dueCount > 0
  return (
    <Link
      to={`/decks/${deck.id}`}
      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line py-3 pr-1 transition-colors hover:bg-surface-2/45 sm:grid-cols-[minmax(0,1fr)_74px_104px_132px_18px] sm:gap-4"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="h-9 w-[3px] shrink-0" style={{ background: `hsl(${deck.hue} 30% 42%)` }} aria-hidden />
        <div className="min-w-0">
          <p className="truncate font-serif text-[17px] font-semibold leading-snug">{deck.title}</p>
          <p className="mt-0.5 truncate text-[12.5px] text-muted">
            {[deck.topic, deck.chapter].filter(Boolean).join(' · ') || `${deck.cardCount} cards`}
            {[deck.topic, deck.chapter].filter(Boolean).length > 0 && <span className="text-faint"> · {deck.cardCount} cards</span>}
          </p>
        </div>
      </div>

      <div className="text-right">
        {due ? (
          <span className="bg-mark px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums text-fg">{deck.dueCount} due</span>
        ) : (
          <span className="text-[12px] tabular-nums text-faint">{deck.newCount > 0 ? `${deck.newCount} new` : '—'}</span>
        )}
      </div>

      <span className="hidden text-[12px] tabular-nums text-muted sm:block">{deck.lastStudiedAt ? relativeTime(deck.lastStudiedAt) : 'Not studied'}</span>

      <div className="hidden items-center gap-2 sm:flex">
        <span className="h-[3px] flex-1 bg-surface-2">
          <span className="block h-full bg-accent" style={{ width: `${deck.mastery}%` }} />
        </span>
        <span className="w-9 text-right text-[11.5px] tabular-nums text-muted">{deck.mastery}%</span>
      </div>

      <ArrowRight className="hidden size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg sm:block" />
    </Link>
  )
}
