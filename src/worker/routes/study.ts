import { Hono } from 'hono'

import { privateJson } from '../auth'
import { CARD_SELECT, MISSED_SELECT, mapCard, now } from '../db'
import type { AppContext } from '../env'
import { recordAnswers } from '../record'
import { longestInterval } from '../schedule'
import { dayStart, examTime, MAX_NEW_PER_DAY, newCardsSince, readSettings, validDate } from '../settings'
import type { StudyQueue, StudySettings } from '../../shared/types'

// Study across the whole library: the daily mixed review, the cards missed most,
// and the two settings that pace them.
export const study = new Hono<AppContext>()

const DAY = 86_400_000
/** One sitting. Anything left over is still due, and is offered in the next round. */
const SITTING = 60
const MISSED = 20

type Row = Record<string, unknown>
const isNew = `p.next_due IS NULL`

study.get('/today', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const t = now()
  const settings = await readSettings(db, owner)
  const introduced = await newCardsSince(db, owner, dayStart(c.req.query('dayStart'), t))
  const allowance = Math.max(0, settings.newPerDay - introduced)
  const count = (where: string, ...args: unknown[]) =>
    db.prepare(`SELECT COUNT(*) AS n FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.owner_sub = ? AND ${where}`).bind(owner, ...args).first<{ n: number }>()

  const due = Number((await count(`p.next_due <= ?`, t))?.n ?? 0)
  const unseen = Number((await count(isNew))?.n ?? 0)
  const reviews = await db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND p.next_due <= ? ORDER BY p.next_due ASC, c.id ASC LIMIT ${SITTING}`).bind(owner, t).all<Row>()
  const room = Math.min(allowance, SITTING - reviews.results.length)
  // By position first, so new cards come from many decks rather than one topic.
  const fresh = room > 0 ? (await db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND ${isNew} ORDER BY c.position ASC, c.deck_id ASC LIMIT ${room}`).bind(owner).all<Row>()).results : []
  const body: StudyQueue = {
    cards: [...reviews.results, ...fresh].map(mapCard),
    due,
    unseen,
    newToday: Math.min(allowance, unseen),
  }
  return privateJson(c, body)
})

study.get('/missed', async (c) => {
  const rows = await c
    .get('db')
    .prepare(`${MISSED_SELECT} LIMIT ${MISSED}`)
    .bind(c.get('user').sub)
    .all<Row>()
  return privateJson(c, { cards: rows.results.map(mapCard) })
})

study.post('/sessions', async (c) => {
  const input = await c.req.json<{ id?: string; results?: unknown; offset?: number; durationMs?: number }>()
  const recorded = await recordAnswers(c.get('db'), c.get('user').sub, null, { ...input, mode: 'review' })
  if (recorded === null) return c.json({ error: 'Nothing to record.' }, 400)
  if (recorded === 'gap') return c.json({ error: 'Earlier answers in this round are missing.' }, 409)
  return privateJson(c, { session: recorded.session }, recorded.created ? 201 : 200)
})

study.patch('/settings', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<{ examDate?: unknown; newPerDay?: unknown }>()
  const settings: StudySettings = await readSettings(db, owner)
  if (input.examDate !== undefined) {
    if (input.examDate !== null && !validDate(input.examDate)) return c.json({ error: 'Choose a valid exam date.' }, 400)
    settings.examDate = input.examDate
  }
  if (input.newPerDay !== undefined) {
    if (typeof input.newPerDay !== 'number' || !Number.isInteger(input.newPerDay) || input.newPerDay < 0 || input.newPerDay > MAX_NEW_PER_DAY) {
      return c.json({ error: `Choose between 0 and ${MAX_NEW_PER_DAY} new cards a day.` }, 400)
    }
    settings.newPerDay = input.newPerDay
  }
  const statements = [db.prepare(`UPDATE users SET exam_date = ?, new_per_day = ? WHERE owner_sub = ?`).bind(settings.examDate, settings.newPerDay, owner)]

  // Reviews already booked for after the exam are drawn in, keeping their order and
  // spread. Once moved they fall before the exam, so saving again leaves them alone.
  const t = now()
  const examAt = examTime(settings)
  if (examAt !== null && examAt > t) {
    const share = longestInterval(t, examAt) / 30
    statements.push(db.prepare(`UPDATE card_progress SET next_due = ROUND(? + (next_due - ?) * ?) WHERE owner_sub = ? AND next_due >= ? AND next_due <= ?`).bind(t, t, share, owner, examAt, t + 30 * DAY))
  }
  await db.batch(statements)
  return privateJson(c, settings)
})
