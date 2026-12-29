import { useState } from 'react'

import type { Card } from '../../shared/types'

/**
 * The cards of one round, drawn once and held until `redraw`. The queries behind it
 * refetch in the background (opening a deck and saving a round both cause it),
 * and a round derived from the live data would reshuffle under the learner. Pass
 * no cards while they are loading; `ready` turns true once the round is drawn.
 */
export function useRound<T>(key: string, cards: Card[] | undefined, build: (cards: Card[]) => T[]) {
  const [round, setRound] = useState<{ key: string; items: T[] } | null>(null)
  let items = round?.key === key ? round.items : undefined
  if (!items && cards) {
    items = build(cards)
    setRound({ key, items })
  }
  return { items: items ?? [], ready: items !== undefined, redraw: () => setRound(null) }
}
