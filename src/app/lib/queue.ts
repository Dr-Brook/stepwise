import type { Card } from '../../shared/types'
import { shuffle } from './random'

export const isNew = (card: Card) => card.progress.nextDue === null
export const isDue = (card: Card, now = Date.now()) => card.progress.nextDue !== null && card.progress.nextDue <= now

/**
 * One deck's flashcard round: reviews that have come round, plus as many new cards
 * as the day still allows, shuffled together. Empty when there is nothing to do.
 */
export function dueRound(cards: Card[], newLeft: number): Card[] {
  return shuffle([...cards.filter((c) => isDue(c)), ...cards.filter(isNew).slice(0, newLeft)])
}

/** Shuffled, and never two cards in a row from one deck while another has some left. */
export function interleave(cards: Card[]): Card[] {
  const piles = new Map<string, Card[]>()
  for (const card of shuffle(cards)) piles.set(card.deckId, [...(piles.get(card.deckId) ?? []), card])
  const out: Card[] = []
  while (out.length < cards.length) {
    const last = out.at(-1)?.deckId
    const open = [...piles.entries()].filter(([, pile]) => pile.length > 0)
    const others = open.filter(([deckId]) => deckId !== last)
    // Draw in proportion to what is left, so a big deck is not all stacked at the
    // end; once a deck holds half of what remains it has to be next.
    const left = cards.length - out.length
    const from = others.length === 0 ? open : (others.filter(([, pile]) => pile.length * 2 > left).length ? others.filter(([, pile]) => pile.length * 2 > left) : others)
    let at = Math.floor(Math.random() * from.reduce((n, [, pile]) => n + pile.length, 0))
    const pile = (from.find(([, p]) => (at -= p.length) < 0) ?? from[0])[1]
    out.push(pile.pop()!)
  }
  return out
}
