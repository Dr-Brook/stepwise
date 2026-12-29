import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { Hono } from 'hono'

import { COLUMNS, SCHEMA } from '../src/worker/db'
import type { AppContext } from '../src/worker/env'
import { account } from '../src/worker/routes/account'
import { decks } from '../src/worker/routes/decks'
import { study } from '../src/worker/routes/study'
import type { Deck, Me, Stats, StudyQueue } from '../src/shared/types'

const DAY = 86_400_000

/** Two decks, 'a' and 'b', with 30 cards each, and one card belonging to someone else. */
function library() {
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
    run: async () => (/^\s*SELECT/i.test(sql) ? { results: sqlite.prepare(sql).all(...args) } : { meta: { changes: sqlite.prepare(sql).run(...args).changes } }),
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
  })
  const db = {
    prepare: (sql: string) => make(sql),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      const out = []
      for (const statement of list) out.push(await statement.run())
      return out
    },
  } as unknown as D1Database

  sqlite.run(`INSERT INTO users (owner_sub, seeded_at, created_at) VALUES ('me', 1, 1)`)
  for (const deck of ['a', 'b']) {
    sqlite.run(`INSERT INTO decks (id, owner_sub, title, created_at, updated_at) VALUES (?, 'me', ?, 0, 0)`, [deck, `Deck ${deck}`])
    for (let i = 0; i < 30; i++) {
      sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, 'me', ?, 't', 'd', ?, 0)`, [`${deck}${i}`, deck, i])
    }
  }
  sqlite.run(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, created_at) VALUES ('theirs', 'other', 'z', 't', 'd', 0)`)

  const app = new Hono<AppContext>()
  app.use('*', async (c, next) => {
    c.set('db', db)
    c.set('user', { sub: 'me' } as never)
    await next()
  })
  app.route('/', account)
  app.route('/decks', decks)
  app.route('/study', study)
  const send = (method: string, path: string, body: unknown) => app.request(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, {})
  const get = async <T>(path: string) => (await (await app.request(path, {}, {})).json()) as T
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = (sql: string) => sqlite.prepare(sql).get() as any
  return { sqlite, send, get, row }
}

const right = (...ids: string[]) => ids.map((cardId) => ({ cardId, correct: true }))

test('unseen cards are new, not due, and join the day’s review up to the limit', async () => {
  const { get, send } = library()
  const { items } = await get<{ items: Deck[] }>('/decks')
  expect(items.map((d) => [d.dueCount, d.newCount])).toEqual([[0, 30], [0, 30]])

  const first = await get<StudyQueue>('/study/today')
  expect(first).toMatchObject({ due: 0, unseen: 60, newToday: 20 })
  expect(first.cards).toHaveLength(20)
  expect(new Set(first.cards.map((c) => c.deckId))).toEqual(new Set(['a', 'b']))

  await send('POST', '/study/sessions', { id: crypto.randomUUID(), results: right(...first.cards.slice(0, 15).map((c) => c.id)) })
  expect(await get<StudyQueue>('/study/today')).toMatchObject({ due: 0, unseen: 45, newToday: 5 })
  expect((await get<Me>('/me')).newLeftToday).toBe(5)

  await send('PATCH', '/study/settings', { newPerDay: 0 })
  expect((await get<StudyQueue>('/study/today')).cards).toHaveLength(0)
})

test('answers saved one at a time make one session, and a repeat adds nothing', async () => {
  const { send, row } = library()
  const id = crypto.randomUUID()
  const post = (offset: number, results: unknown) => send('POST', '/decks/a/sessions', { id, mode: 'flashcards', offset, results })

  expect((await post(0, right('a0'))).status).toBe(201)
  expect((await post(1, [{ cardId: 'a1', correct: false }])).status).toBe(200)
  // The reply was lost, so the client sends that answer again with the next one.
  expect(await (await post(1, [{ cardId: 'a1', correct: false }, ...right('a2')])).json()).toMatchObject({ session: { score: 2, total: 3 } })
  expect(await (await post(0, right('a0'))).json()).toMatchObject({ session: { score: 2, total: 3 } })
  expect((await post(9, right('a3'))).status).toBe(409)

  expect(row(`SELECT COUNT(*) AS n FROM sessions`).n).toBe(1)
  expect(row(`SELECT incorrect FROM card_progress WHERE card_id = 'a1'`).incorrect).toBe(1)
  expect(row(`SELECT correct FROM card_progress WHERE card_id = 'a0'`).correct).toBe(1)
})

test('a mixed round files each card under its own deck and ignores other accounts', async () => {
  const { send, get, row } = library()
  const response = await send('POST', '/study/sessions', { id: crypto.randomUUID(), results: right('a0', 'b0', 'theirs') })
  expect(await response.json()).toMatchObject({ session: { score: 2, total: 3 } })
  expect(row(`SELECT deck_id FROM card_progress WHERE card_id = 'b0'`).deck_id).toBe('b')
  expect(row(`SELECT COUNT(*) AS n FROM card_progress WHERE card_id = 'theirs'`).n).toBe(0)
  expect((await get<Stats>('/stats')).recent[0]).toMatchObject({ mode: 'review', total: 3 })
  // A deck round must not reach into another deck either.
  expect((await send('POST', '/decks/a/sessions', { mode: 'learn', results: right('b1') })).status).toBe(400)
})

test('missed cards are listed worst first until they are mastered', async () => {
  const { sqlite, get } = library()
  const progress = (id: string, incorrect: number, mastery: number) =>
    sqlite.run(`INSERT INTO card_progress (card_id, owner_sub, deck_id, incorrect, mastery, next_due) VALUES (?, 'me', 'a', ?, ?, 1)`, [id, incorrect, mastery])
  progress('a0', 1, 20)
  progress('a1', 4, 50)
  progress('a2', 9, 85)
  progress('a3', 0, 10)
  const ids = (cards: { id: string }[]) => cards.map((c) => c.id)
  expect(ids((await get<{ cards: { id: string }[] }>('/study/missed')).cards)).toEqual(['a1', 'a0'])
  expect(ids((await get<Stats>('/stats')).missed)).toEqual(['a1', 'a0'])
})

test('setting an exam date draws later reviews in ahead of it, once', async () => {
  const { sqlite, send, row, get } = library()
  const now = Date.now()
  const due = (id: string, days: number) => sqlite.run(`INSERT INTO card_progress (card_id, owner_sub, deck_id, mastery, next_due) VALUES (?, 'me', 'a', 50, ?)`, [id, now + days * DAY])
  due('a0', 28)
  due('a1', 14)
  due('a2', 2)
  const at = (id: string) => Number(row(`SELECT next_due FROM card_progress WHERE card_id = '${id}'`).next_due)
  const examDate = new Date(now + 10 * DAY).toISOString().slice(0, 10)
  const exam = Date.parse(`${examDate}T00:00:00Z`)

  expect((await send('PATCH', '/study/settings', { examDate })).status).toBe(200)
  const moved = [at('a0'), at('a1')]
  expect(moved[0]).toBeLessThan(exam)
  expect(moved[1]).toBeLessThan(moved[0])
  expect(moved[1]).toBeGreaterThan(now)
  expect(at('a2')).toBe(now + 2 * DAY)
  await send('PATCH', '/study/settings', { examDate })
  expect([at('a0'), at('a1')]).toEqual(moved)
  expect((await get<Me>('/me')).settings).toEqual({ examDate, newPerDay: 20 })
})

test('settings that make no sense are refused', async () => {
  const { send } = library()
  for (const body of [{ examDate: '2027-02-30' }, { examDate: 'soon' }, { newPerDay: -1 }, { newPerDay: 1.5 }, { newPerDay: 201 }, { newPerDay: '5' }]) {
    expect((await send('PATCH', '/study/settings', body)).status).toBe(400)
  }
})
