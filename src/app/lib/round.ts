import { useState } from 'react'

import type { Card } from '../../shared/types'

/**
 * The cards of one round, drawn once and held until `redraw`. The deck query
 * refetches in the background (opening a deck and saving a round both cause it),
 * and a round derived from the live data would reshuffle under the learner.
 */
export function useRound<T>(deckId: string | undefined, cards: Card[] | undefined, build: (cards: Card[]) => T[]) {
  const [round, setRound] = useState<{ deckId: string | undefined; items: T[] } | null>(null)
  let items = round?.deckId === deckId ? round?.items : undefined
  if (!items && cards) {
    items = build(cards)
    setRound({ deckId, items })
  }
  return { items: items ?? [], redraw: () => setRound(null) }
}
