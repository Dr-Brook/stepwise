import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { COLUMNS, SCHEMA } from '../src/worker/db'
import { seedUser, syncStarterDecks } from '../src/worker/starter-sync'

// The shared routes speak D1; a file-backed SQLite is enough to exercise them.
const OWNER = 'owner-1'

function memoryDb() {
  const sqlite = new Database(':memory:')
  for (const sql of SCHEMA) sqlite.run(sql)
  for (const sql of COLUMNS) {
    try {
      sqlite.run(sql)
    } catch {
      // The column is already in the table.
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const make = (sql: string, args: any[] = []): any => ({
    bind: (...next: unknown[]) => make(sql, next),
    run: async () => ({ meta: { changes: sqlite.prepare(sql).run(...args).changes } }),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
  })

  const db = {
    prepare: (sql: string) => make(sql),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      const results = []
      for (const statement of list) results.push(await statement.run())
      return results
    },
  } as unknown as D1Database

  return { db, sqlite }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const one = (sqlite: Database, sql: string, ...args: any[]) => sqlite.prepare(sql).get(...args) as any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const many = (sqlite: Database, sql: string, ...args: any[]) => sqlite.prepare(sql).all(...args) as any[]

async function seededAccount() {
  const { db, sqlite } = memoryDb()
  await db.prepare(`INSERT INTO users (owner_sub, created_at) VALUES (?, ?)`).bind(OWNER, Date.now()).run()
  await seedUser(db, OWNER)
  return { db, sqlite }
}

test('a fresh library is seeded with keyed starter decks and cards', async () => {
  const { sqlite } = await seededAccount()
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM decks WHERE owner_sub = ?`, OWNER).n).toBe(22)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE owner_sub = ?`, OWNER).n).toBe(520)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE owner_sub = ? AND seed_key IS NULL`, OWNER).n).toBe(0)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM decks WHERE owner_sub = ? AND seed_hash IS NULL`, OWNER).n).toBe(0)
})

test('an edited deck is updated in place and keeps its progress', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Renal'`, OWNER)
  const card = one(sqlite, `SELECT id, term FROM cards WHERE deck_id = ? ORDER BY position LIMIT 1`, deck.id)

  sqlite.run(`INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery) VALUES (?, ?, ?, 5, 1, 2, 90)`, [
    card.id,
    OWNER,
    deck.id,
  ])
  // The library was seeded from a version whose wording has since changed.
  sqlite.run(`UPDATE cards SET definition = 'older wording' WHERE id = ?`, [card.id])
  sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  const after = one(sqlite, `SELECT id, definition, seed_key FROM cards WHERE id = ?`, card.id)
  expect(after).not.toBeNull()
  expect(after.definition).not.toBe('older wording')
  expect(after.seed_key).toBe(card.term)
  expect(one(sqlite, `SELECT mastery FROM card_progress WHERE card_id = ?`, card.id).mastery).toBe(90)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE deck_id = ?`, deck.id).n).toBe(28)
})

test('a learner’s own card survives, a leftover duplicate does not', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Renal'`, OWNER)
  const card = one(sqlite, `SELECT term FROM cards WHERE deck_id = ? ORDER BY position LIMIT 1`, deck.id)

  // A duplicate of a seeded prompt with no key, as older content left behind.
  sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES ('leftover', ?, ?, ?, 'copy', 90, 1)`, [
    OWNER,
    deck.id,
    card.term,
  ])
  sqlite.run(`INSERT INTO card_progress (card_id, owner_sub, deck_id, mastery) VALUES ('leftover', ?, ?, 40)`, [OWNER, deck.id])
  // A card of the learner's own, which no update may touch.
  sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES ('mine', ?, ?, 'My own card', 'mine', 91, 2)`, [
    OWNER,
    deck.id,
  ])
  sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'leftover'`).n).toBe(0)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM card_progress WHERE card_id = 'leftover'`).n).toBe(0)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'mine'`).n).toBe(1)
})

test('adopting a pre-gate deck drops prompts the content retired', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Public health sciences'`, OWNER)
  // Rewind this deck to the shape the old build left behind.
  sqlite.run(`UPDATE decks SET seed_key = NULL, seed_hash = NULL WHERE id = ?`, [deck.id])
  sqlite.run(`UPDATE cards SET seed_key = NULL WHERE deck_id = ?`, [deck.id])
  sqlite.run(
    `INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES ('retired', ?, ?, 'Cohort studies', 'older wording', 90, 1)`,
    [OWNER, deck.id],
  )
  sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES ('mine', ?, ?, 'My own card', 'mine', 91, 2)`, [
    OWNER,
    deck.id,
  ])

  await syncStarterDecks(db, OWNER)

  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'retired'`).n).toBe(0)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'mine'`).n).toBe(1)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE deck_id = ?`, deck.id).n).toBe(19)
})

test('a card split into parts is replaced by them, in keyed and older libraries alike', async () => {
  for (const keyed of [true, false]) {
    const { db, sqlite } = await seededAccount()
    const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Pathology'`, OWNER)
    sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, seed_key, created_at) VALUES ('whole', ?, ?, 'Types of necrosis', 'all six', 90, ?, 1)`, [
      OWNER,
      deck.id,
      keyed ? 'Types of necrosis' : null,
    ])
    if (keyed) sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])
    else {
      sqlite.run(`UPDATE decks SET seed_key = NULL, seed_hash = NULL WHERE id = ?`, [deck.id])
      sqlite.run(`UPDATE cards SET seed_key = NULL WHERE deck_id = ?`, [deck.id])
    }

    await syncStarterDecks(db, OWNER)

    expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'whole'`).n).toBe(0)
    expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE deck_id = ? AND term LIKE '% necrosis'`, deck.id).n).toBe(6)
  }
})

test('a keyed deck keeps the learner’s card that reuses a retired prompt', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Public health sciences'`, OWNER)
  sqlite.run(
    `INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES ('mine-retired', ?, ?, 'Cohort studies', 'my own wording', 90, 1)`,
    [OWNER, deck.id],
  )
  // Force a content update, so the deck is synced while already keyed.
  sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'mine-retired'`).n).toBe(1)
})

test('a prompt the content gains is inserted as a new card', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Renal'`, OWNER)
  const gone = one(sqlite, `SELECT id, term FROM cards WHERE deck_id = ? ORDER BY position DESC LIMIT 1`, deck.id)
  sqlite.run(`DELETE FROM cards WHERE id = ?`, [gone.id])
  sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  const back = one(sqlite, `SELECT id, seed_key FROM cards WHERE deck_id = ? AND term = ?`, deck.id, gone.term)
  expect(back.id).not.toBe(gone.id)
  expect(back.seed_key).toBe(gone.term)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE deck_id = ?`, deck.id).n).toBe(28)
})

test('a repeated key collapses onto the older row and keeps its progress', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Renal'`, OWNER)
  const card = one(sqlite, `SELECT id, term, created_at FROM cards WHERE deck_id = ? ORDER BY position LIMIT 1`, deck.id)
  sqlite.run(`INSERT INTO card_progress (card_id, owner_sub, deck_id, mastery) VALUES (?, ?, ?, 80)`, [card.id, OWNER, deck.id])
  // What a lost race between two workers leaves behind: a newer row, no progress.
  sqlite.run(
    `INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, seed_key, created_at) VALUES ('clone', ?, ?, ?, 'copy', 99, ?, ?)`,
    [OWNER, deck.id, card.term, card.term, Number(card.created_at) + 5],
  )
  sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE id = 'clone'`).n).toBe(0)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM cards WHERE deck_id = ?`, deck.id).n).toBe(28)
  expect(one(sqlite, `SELECT mastery FROM card_progress WHERE card_id = ?`, card.id).mastery).toBe(80)
})

test('a content change restores the filing but leaves the learner’s description alone', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Renal'`, OWNER)
  // The deck description is editable in the app, so it belongs to the learner.
  sqlite.run(`UPDATE decks SET description = 'my own words', section = NULL WHERE id = ?`, [deck.id])
  sqlite.run(`UPDATE decks SET seed_hash = 'stale' WHERE id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  const after = one(sqlite, `SELECT description, section, seed_hash FROM decks WHERE id = ?`, deck.id)
  expect(after.description).toBe('my own words')
  expect(after.section).toBe('Section III')
  expect(after.seed_hash).not.toBe('stale')
})

test('every starter deck seeds exactly one card per prompt', async () => {
  const { sqlite } = await seededAccount()
  // Prompt is the card's identity: a deck that repeated one would have two cards
  // fighting over the same row, so this is the invariant the gate depends on.
  expect(many(sqlite, `SELECT deck_id, term FROM cards WHERE owner_sub = ? GROUP BY deck_id, term HAVING COUNT(*) > 1`, OWNER)).toEqual([])
  expect(many(sqlite, `SELECT id FROM cards WHERE owner_sub = ? AND (TRIM(term) = '' OR TRIM(definition) = '')`, OWNER)).toEqual([])
  // Starter titles are deck keys, so a repeated one would collapse two decks.
  expect(many(sqlite, `SELECT title FROM decks WHERE owner_sub = ? GROUP BY title HAVING COUNT(*) > 1`, OWNER)).toEqual([])
})

test('a library seeded before the gate adopts its cards without new ids', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Genetics'`, OWNER)
  const before = many(sqlite, `SELECT id FROM cards WHERE deck_id = ? ORDER BY position`, deck.id).map((row) => row.id)

  sqlite.run(`UPDATE decks SET seed_key = NULL, seed_hash = NULL WHERE id = ?`, [deck.id])
  sqlite.run(`UPDATE cards SET seed_key = NULL WHERE deck_id = ?`, [deck.id])

  await syncStarterDecks(db, OWNER)

  const after = many(sqlite, `SELECT id FROM cards WHERE deck_id = ? ORDER BY position`, deck.id).map((row) => row.id)
  expect(after).toEqual(before)
  expect(one(sqlite, `SELECT seed_key FROM decks WHERE id = ?`, deck.id).seed_key).toBe('Genetics')
})

test('nothing is rewritten when the content has not changed, and a deleted deck stays gone', async () => {
  const { db, sqlite } = await seededAccount()
  const deck = one(sqlite, `SELECT id FROM decks WHERE owner_sub = ? AND title = 'Pathology'`, OWNER)
  const card = one(sqlite, `SELECT id FROM cards WHERE deck_id = ? ORDER BY position LIMIT 1`, deck.id)
  sqlite.run(`UPDATE cards SET definition = 'my own note' WHERE id = ?`, [card.id])

  await syncStarterDecks(db, OWNER)
  expect(one(sqlite, `SELECT definition FROM cards WHERE id = ?`, card.id).definition).toBe('my own note')

  // A starter deck the learner removed is not resurrected by a later load.
  sqlite.run(`DELETE FROM cards WHERE deck_id = ?`, [deck.id])
  sqlite.run(`DELETE FROM decks WHERE id = ?`, [deck.id])
  await syncStarterDecks(db, OWNER)
  expect(one(sqlite, `SELECT COUNT(*) AS n FROM decks WHERE owner_sub = ?`, OWNER).n).toBe(21)
})
