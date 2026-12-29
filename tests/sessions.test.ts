import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { Hono } from 'hono'

import { COLUMNS, SCHEMA } from '../src/worker/db'
import type { AppContext } from '../src/worker/env'
import { decks } from '../src/worker/routes/decks'
import { advance, type Progress } from '../src/worker/schedule'

const DAY = 86_400_000
const NEW: Progress = { correct: 0, incorrect: 0, streak: 0, mastery: 0, nextDue: null }

test('repeating a card before it is due is recorded but does not space it', () => {
  const first = advance(NEW, true, 0)
  expect(first).toEqual({ correct: 1, incorrect: 0, streak: 1, mastery: 35, nextDue: 2 * DAY })
  let card = first
  for (let i = 1; i <= 4; i++) card = advance(card, true, i * 60_000)
  expect(card).toEqual({ ...first, correct: 5 })
})

test('correct answers on due cards stretch the interval up to 30 days', () => {
  let card = NEW
  const intervals: number[] = []
  for (let i = 0; i < 6; i++) {
    const at = card.nextDue ?? 0
    card = advance(card, true, at)
    intervals.push((card.nextDue! - at) / DAY)
  }
  expect(intervals).toEqual([2, 4, 8, 16, 30, 30])
  expect(card.mastery).toBeGreaterThanOrEqual(80)
})

test('a miss counts even before the due date, and the card can be relearned', () => {
  const missed = advance(advance(NEW, true, 0), false, 1000)
  expect(missed).toMatchObject({ incorrect: 1, streak: 0, mastery: 18, nextDue: 1000 })
  expect(advance(missed, true, 2000).nextDue).toBe(2000 + 2 * DAY)
})

test('an easier way of answering earns less', () => {
  const recall = advance(NEW, true, 0, 'flashcards')
  const choice = advance(NEW, true, 0, 'learn')
  const match = advance(NEW, true, 0, 'match')
  expect(choice).toMatchObject({ streak: 1, mastery: 18, nextDue: DAY })
  expect(match).toMatchObject({ streak: 0, mastery: 9, nextDue: DAY })
  expect(advance(NEW, true, 0, 'review')).toEqual(recall)
  // A miss costs the same however it was made.
  expect(advance(recall, false, 5, 'match')).toEqual(advance(recall, false, 5, 'flashcards'))
})

test('no review is booked for after the exam', () => {
  const strong: Progress = { correct: 5, incorrect: 0, streak: 5, mastery: 90, nextDue: 0 }
  for (const days of [1, 3, 10, 40, 100]) {
    const next = advance(strong, true, 0, 'flashcards', days * DAY)
    expect(next.nextDue!).toBeLessThanOrEqual(days * DAY)
    expect(next.nextDue! / DAY).toBe(Math.min(30, Math.max(1, days / 2)))
  }
  expect(advance(strong, true, 5 * DAY, 'flashcards', DAY).nextDue).toBe(35 * DAY)
})

/** The deck routes over SQLite, refusing more bound values than D1 allows. */
function studyApp(cardCount: number) {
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
  const make = (sql: string, args: any[] = []): any => {
    if (args.length > 100) throw new Error('too many SQL variables')
    return {
      bind: (...next: unknown[]) => make(sql, next),
      run: async () => ({ meta: { changes: sqlite.prepare(sql).run(...args).changes } }),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      first: async () => sqlite.prepare(sql).get(...args) ?? null,
    }
  }
  const db = {
    prepare: (sql: string) => make(sql),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      for (const statement of list) await statement.run()
    },
  } as unknown as D1Database

  sqlite.run(`INSERT INTO decks (id, owner_sub, title, created_at, updated_at) VALUES ('d', 'me', 'Big', 0, 0)`)
  const ids = Array.from({ length: cardCount }, (_, i) => `card-${i}`)
  for (const id of ids) sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, created_at) VALUES (?, 'me', 'd', 't', 'd', 0)`, [id])

  const app = new Hono<AppContext>()
  app.use('*', async (c, next) => {
    c.set('db', db)
    c.set('user', { sub: 'me' } as never)
    await next()
  })
  app.route('/decks', decks)
  const record = (body: unknown) => app.request('/decks/d/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const count = (sql: string) => (sqlite.prepare(sql).get() as { n: number }).n
  return { ids, record, count }
}

test('a round larger than D1’s parameter limit is saved in full', async () => {
  const { ids, record, count } = studyApp(150)
  const response = await record({ mode: 'flashcards', results: ids.map((cardId) => ({ cardId, correct: true })) })
  expect(response.status).toBe(201)
  expect(await response.json()).toMatchObject({ session: { score: 150, total: 150 } })
  expect(count(`SELECT COUNT(*) AS n FROM card_progress`)).toBe(150)
})

test('retrying a round that was already saved does not count it twice', async () => {
  const { ids, record, count } = studyApp(1)
  const body = { id: crypto.randomUUID(), mode: 'learn', results: [{ cardId: ids[0], correct: false }] }
  const first = (await (await record(body)).json()) as unknown
  const again = await record(body)
  expect(again.status).toBe(200)
  expect((await again.json()) as unknown).toEqual(first)
  expect(count(`SELECT COUNT(*) AS n FROM sessions`)).toBe(1)
  expect(count(`SELECT incorrect AS n FROM card_progress`)).toBe(1)
})
