import { expect, test } from 'bun:test'

import { parseBackup } from '../src/worker/routes/transfer'

const deck = { id: 'd1', title: '  Renal  ', hue: 300, createdAt: 1, updatedAt: 2, lastAccessedAt: 8, lastStudiedAt: null }
const card = { id: 'c1', deckId: 'd1', term: 'Loop diuretics', definition: 'NKCC2', position: 0, createdAt: 3 }

test('a backup is validated and trimmed to the fields the schema knows', () => {
  const backup = parseBackup({
    version: 1,
    exportedAt: 10,
    decks: [deck],
    cards: [{ ...card, extra: 'ignored' }],
    progress: [{ cardId: 'c1', deckId: 'd1', correct: 2, incorrect: 1, streak: 1, mastery: 140, nextDue: null, lastSeen: 9 }],
    sessions: [
      { id: 's1', deckId: 'd1', mode: 'learn', score: 2, total: 3, durationMs: 1000, createdAt: 11 },
      { id: 's2', deckId: 'd1', mode: 'nonsense', score: 0, total: 1, durationMs: 1, createdAt: 12 },
    ],
  })
  expect(backup.decks[0].title).toBe('Renal')
  expect(backup.decks[0].lastAccessedAt).toBe(8)
  expect(backup.cards[0]).not.toHaveProperty('extra')
  expect(backup.progress[0].mastery).toBe(100)
  // The unknown mode is dropped rather than stored.
  expect(backup.sessions).toHaveLength(1)
  expect(backup.sessions[0].mode).toBe('learn')
})

test('ids are minted when a file leaves them out, so a restore cannot collide', () => {
  const backup = parseBackup({ version: 1, decks: [{ title: 'No id' }], cards: [{ deckId: '', term: 'a', definition: 'b' }] })
  expect(backup.decks[0].id).toBe('deck-0')
  expect(backup.decks[0].hue).toBe(250)
  expect(backup.cards[0].id).toBe('card-0')
})

test('files that are not this app’s backup are refused with a readable message', () => {
  expect(() => parseBackup(null)).toThrow('not a Stepwise backup')
  expect(() => parseBackup({ version: 2, decks: [deck] })).toThrow('different version')
  expect(() => parseBackup({ version: 1, decks: [] })).toThrow('no decks')
  expect(() => parseBackup({ version: 1, decks: Array.from({ length: 5001 }, () => deck) })).toThrow('more than 5000 decks')
})
