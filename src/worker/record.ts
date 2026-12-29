import { id, now } from './db'
import { advance, type Progress } from './schedule'
import { examTime, readSettings } from './settings'
import type { SessionResult, StudyMode } from '../shared/types'

// D1 binds at most 100 parameters per statement, and the owner and deck take two.
const ID_CHUNK = 90
const MAX_RESULTS = 500

/** Rounds that mix decks are filed under this id rather than under one deck. */
export const MIXED = 'mixed'

type Input = { id?: unknown; mode: StudyMode; results?: unknown; offset?: unknown; durationMs?: unknown }
export type Recorded = { created: boolean; session: { id: string; score: number; total: number; accuracy: number } }

const reply = (sessionId: string, score: number, total: number) => ({ id: sessionId, score, total, accuracy: total ? Math.round((score / total) * 100) : 0 })

/**
 * Records answers as the learner gives them. The client names the round and says
 * how many of its answers came before the ones in this request, so a request sent
 * again after a lost reply adds nothing twice. Returns null when there is nothing
 * to record, and 'gap' when answers before these never arrived.
 */
export async function recordAnswers(db: D1Database, owner: string, deckId: string | null, input: Input): Promise<Recorded | 'gap' | null> {
  const sent = (Array.isArray(input.results) ? (input.results as Partial<SessionResult>[]) : [])
    .filter((r): r is SessionResult => typeof r?.cardId === 'string' && typeof r.correct === 'boolean')
    .slice(0, MAX_RESULTS)
  if (sent.length === 0) return null

  const sessionId = typeof input.id === 'string' && /^[\w-]{16,64}$/.test(input.id) ? input.id : id()
  const saved = await db.prepare(`SELECT score, total FROM sessions WHERE owner_sub = ? AND id = ?`).bind(owner, sessionId).first<{ score: number; total: number }>()
  const already = Number(saved?.total ?? 0)
  const offset = Math.max(0, Math.round(Number(input.offset) || 0))
  if (offset > already) return 'gap'
  const results = sent.slice(already - offset)
  if (results.length === 0) return { created: false, session: reply(sessionId, Number(saved?.score ?? 0), already) }

  const ids = [...new Set(results.map((r) => r.cardId))]
  const cards = new Map<string, { deckId: string; firstSeen: number | null; progress: Progress }>()
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const chunk = ids.slice(i, i + ID_CHUNK)
    const owned = await db
      .prepare(
        `SELECT c.id, c.deck_id, p.correct, p.incorrect, p.streak, p.mastery, p.next_due, p.first_seen FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id
         WHERE c.owner_sub = ? ${deckId === null ? '' : 'AND c.deck_id = ? '}AND c.id IN (${chunk.map(() => '?').join(',')})`,
      )
      .bind(owner, ...(deckId === null ? [] : [deckId]), ...chunk)
      .all<{ id: string; deck_id: string; correct: number | null; incorrect: number | null; streak: number | null; mastery: number | null; next_due: number | null; first_seen: number | null }>()
    for (const row of owned.results) {
      // Progress from before first_seen existed is not a card met today.
      const seenBefore = row.correct !== null
      cards.set(row.id, {
        deckId: row.deck_id,
        firstSeen: row.first_seen === null ? (seenBefore ? 0 : null) : Number(row.first_seen),
        progress: {
          correct: Number(row.correct ?? 0),
          incorrect: Number(row.incorrect ?? 0),
          streak: Number(row.streak ?? 0),
          mastery: Number(row.mastery ?? 0),
          nextDue: row.next_due === null ? null : Number(row.next_due),
        },
      })
    }
  }
  if (cards.size === 0 && !saved) return null

  const t = now()
  const examAt = examTime(await readSettings(db, owner))
  const statements: D1PreparedStatement[] = []
  let score = Number(saved?.score ?? 0)
  // A card deleted part-way through a round still counts towards the total, which
  // is what keeps later offsets lined up.
  const total = already + results.length
  for (const r of results) {
    const card = cards.get(r.cardId)
    if (!card) continue
    if (r.correct) score++
    const next = advance(card.progress, r.correct, t, input.mode, examAt)
    card.progress = next
    card.firstSeen ??= t
    statements.push(
      db
        .prepare(
          `INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen, first_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(card_id) DO UPDATE SET correct = excluded.correct, incorrect = excluded.incorrect, streak = excluded.streak, mastery = excluded.mastery, next_due = excluded.next_due, last_seen = excluded.last_seen, first_seen = excluded.first_seen`,
        )
        .bind(r.cardId, owner, card.deckId, next.correct, next.incorrect, next.streak, next.mastery, next.nextDue, t, card.firstSeen),
    )
  }
  const duration = Math.max(0, Math.round(Number(input.durationMs) || 0))
  statements.push(
    saved
      ? db.prepare(`UPDATE sessions SET score = ?, total = ?, duration_ms = ? WHERE owner_sub = ? AND id = ?`).bind(score, total, duration, owner, sessionId)
      : db
          .prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(sessionId, owner, deckId ?? MIXED, input.mode, score, total, duration, t),
  )
  if (deckId !== null) {
    statements.push(db.prepare(`UPDATE decks SET last_studied_at = ?, last_accessed_at = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, t, t, owner, deckId))
  } else {
    // A mixed round studies these decks without opening them, so "Next up" stays put.
    for (const deck of new Set([...cards.values()].map((card) => card.deckId))) {
      statements.push(db.prepare(`UPDATE decks SET last_studied_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, deck))
    }
  }
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
  return { created: !saved, session: reply(sessionId, score, total) }
}
