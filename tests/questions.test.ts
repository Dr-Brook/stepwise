import { expect, test } from 'bun:test'

import { VIGNETTES } from '../src/app/content/vignettes'
import { bareRange, buildQuestions } from '../src/app/lib/question'
import { dueRound, interleave } from '../src/app/lib/queue'
import type { Card } from '../src/shared/types'
import { decks } from '../src/worker/seed'

const NEVER = { correct: 0, incorrect: 0, streak: 0, mastery: 0, nextDue: null, lastSeen: null }
const cardsOf = (title: string): Card[] =>
  decks
    .find((deck) => deck.title === title)!
    .cards.map(([term, definition], position) => ({ id: `${title}-${position}`, deckId: title, term, definition, position, hasImage: false, progress: NEVER }))

const definitions = new Map(decks.flatMap((deck) => deck.cards))

test('every vignette belongs to a starter card and uses only figures that card gives', () => {
  for (const vignette of VIGNETTES) {
    const definition = definitions.get(vignette.card)
    expect(definition, vignette.card).toBeDefined()
    const figures = `${vignette.card} ${definition}`.match(/\d+(?:[.,]\d+)?/g) ?? []
    for (const figure of vignette.stem.match(/\d+(?:[.,]\d+)?/g) ?? []) expect(figures, vignette.card).toContain(figure)
  }
  expect(new Set(VIGNETTES.map((v) => v.card)).size).toBe(VIGNETTES.length)
})

test('a vignette never gives its answer away', () => {
  for (const vignette of VIGNETTES) {
    expect(vignette.stem.toLowerCase()).not.toContain((vignette.answer ?? vignette.card).toLowerCase())
  }
})

test('every question in every starter deck has four different options and one answer', () => {
  for (const deck of decks) {
    const cards = cardsOf(deck.title)
    for (let round = 0; round < 15; round++) {
      for (const question of buildQuestions(cards, true)) {
        const texts = question.options.map((o) => o.text)
        expect(new Set(texts).size, `${deck.title}: ${question.card.term}`).toBe(4)
        expect(question.answer).toBeGreaterThanOrEqual(0)
        if (question.vignette) expect(texts[question.answer]).toBe(question.vignette.answer ?? question.vignette.card)
        else expect(question.options[question.answer].label).toBe(question.card.term)
      }
    }
  }
})

test('lab value options carry no units before the answer, and show them after', () => {
  for (const title of ['Lab values — blood and serum', 'Lab values — hematologic', 'Lab values — CSF, urine and other']) {
    for (const card of cardsOf(title)) {
      const bare = bareRange(card.definition)
      expect(bare, card.definition).toMatch(/\d/)
      expect(bare.replace(/male|female|fasting|provocative|total|direct/gi, ''), card.definition).not.toMatch(/[a-zμ%]/i)
    }
    for (const question of buildQuestions(cardsOf(title), true)) expect(question.options[question.answer].detail).toBe(question.card.definition)
  }
})

test('a learner’s own deck gets no vignettes', () => {
  expect(buildQuestions(cardsOf('Renal'), false).every((q) => q.vignette === null)).toBe(true)
})

test('a round takes due cards first and new cards only up to the limit', () => {
  const cards = cardsOf('Renal').map((card, i) => ({ ...card, progress: { ...NEVER, nextDue: i < 3 ? 1 : i < 6 ? Date.now() + 1e9 : null } }))
  const round = dueRound(cards, 4).map((c) => c.position)
  expect(round.sort((a, b) => a - b)).toEqual([0, 1, 2, 6, 7, 8, 9])
  const learn = buildQuestions(cards, false).map((q) => q.card.position)
  expect(learn).toEqual(expect.arrayContaining([0, 1, 2]))
  expect(learn.some((p) => p >= 3 && p < 6)).toBe(false)
})

test('a mixed round keeps cards from one deck apart', () => {
  const cards = [...cardsOf('Renal').slice(0, 10), ...cardsOf('Genetics').slice(0, 6), ...cardsOf('Respiratory').slice(0, 5)]
  for (let i = 0; i < 200; i++) {
    const mixed = interleave(cards)
    expect(new Set(mixed.map((c) => c.id)).size).toBe(cards.length)
    expect(mixed.some((card, at) => at > 0 && card.deckId === mixed[at - 1].deckId)).toBe(false)
  }
  expect(interleave(cards.slice(0, 4))).toHaveLength(4)
})
