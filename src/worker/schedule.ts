import type { StudyMode } from '../shared/types'

const DAY = 86_400_000
const MAX_INTERVAL = 30

export type Progress = { correct: number; incorrect: number; streak: number; mastery: number; nextDue: number | null }

/**
 * The longest a card may wait, in days. With an exam date set, no interval is more
 * than half the time left, so every card reviewed today comes round again before
 * the exam. This is the app's own pacing rule, not one taken from the book.
 */
export function longestInterval(at: number, examAt: number | null): number {
  if (examAt === null || examAt <= at) return MAX_INTERVAL
  return Math.min(MAX_INTERVAL, Math.max(1, (examAt - at) / DAY / 2))
}

/**
 * The next state of a card after one attempt. Mastery and the interval grow only
 * when the card was due (or new): answering it again in the same sitting is
 * recorded, but it is not spaced recall and must not push the review further out.
 * A miss always counts, and makes the card due again at once.
 *
 * How much a right answer earns depends on how hard it was to get right. Producing
 * the answer earns full credit. Picking it from four options can be a guess, so
 * Learn earns half the mastery and half the interval. A Match board narrows with
 * every pair, so it only holds the card until tomorrow.
 */
export function advance(previous: Progress, correct: boolean, at: number, mode: StudyMode = 'flashcards', examAt: number | null = null): Progress {
  if (!correct) {
    return { ...previous, incorrect: previous.incorrect + 1, streak: 0, mastery: Math.max(0, Math.round(previous.mastery * 0.5)), nextDue: at }
  }
  const counted = { ...previous, correct: previous.correct + 1 }
  if (previous.nextDue !== null && previous.nextDue > at) return counted

  const gain = Math.max(10, Math.round((100 - previous.mastery) * 0.35))
  if (mode === 'match') return { ...counted, mastery: Math.min(100, previous.mastery + Math.round(gain / 4)), nextDue: at + DAY }

  const share = mode === 'learn' ? 0.5 : 1
  const streak = previous.streak + 1
  const days = Math.min(MAX_INTERVAL, Math.pow(2, streak)) * share
  return {
    ...counted,
    streak,
    mastery: Math.min(100, previous.mastery + Math.round(gain * share)),
    nextDue: Math.round(at + Math.min(days, longestInterval(at, examAt)) * DAY),
  }
}
