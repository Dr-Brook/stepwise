import type { StudySettings } from '../shared/types'

export const DEFAULT_NEW_PER_DAY = 20
export const MAX_NEW_PER_DAY = 200
const DAY = 86_400_000

export async function readSettings(db: D1Database, owner: string): Promise<StudySettings> {
  const row = await db.prepare(`SELECT exam_date, new_per_day FROM users WHERE owner_sub = ?`).bind(owner).first<{ exam_date: string | null; new_per_day: number | null }>()
  return { examDate: row?.exam_date ?? null, newPerDay: row?.new_per_day === null || row?.new_per_day === undefined ? DEFAULT_NEW_PER_DAY : Number(row.new_per_day) }
}

/** The start of the exam day (UTC), or null when there is none. */
export const examTime = (settings: StudySettings): number | null => (settings.examDate ? Date.parse(`${settings.examDate}T00:00:00Z`) : null)

/** A real calendar date in YYYY-MM-DD form. */
export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

/**
 * When the learner's day began. The browser sends its own midnight, because the
 * server only knows UTC; anything that cannot be a midnight near now is ignored.
 */
export function dayStart(value: string | undefined, at: number): number {
  const time = Number(value)
  if (value && Number.isFinite(time) && time <= at && time > at - 2 * DAY) return time
  return at - (at % DAY)
}

export async function newCardsSince(db: D1Database, owner: string, since: number): Promise<number> {
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND first_seen >= ?`).bind(owner, since).first<{ n: number }>()
  return Number(row?.n ?? 0)
}
