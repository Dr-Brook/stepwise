const DAY = 86_400_000

export type Progress = { correct: number; incorrect: number; streak: number; mastery: number; nextDue: number | null }

/**
 * The next state of a card after one attempt. Mastery and the interval grow only
 * when the card was due (or new): answering it again in the same sitting is
 * recorded, but it is not spaced recall and must not push the review further out.
 * A miss always counts, and makes the card due again at once.
 */
export function advance(previous: Progress, correct: boolean, at: number): Progress {
  if (!correct) {
    return { ...previous, incorrect: previous.incorrect + 1, streak: 0, mastery: Math.max(0, Math.round(previous.mastery * 0.5)), nextDue: at }
  }
  const counted = { ...previous, correct: previous.correct + 1 }
  if (previous.nextDue !== null && previous.nextDue > at) return counted
  const streak = previous.streak + 1
  return {
    ...counted,
    streak,
    mastery: Math.min(100, previous.mastery + Math.max(10, Math.round((100 - previous.mastery) * 0.35))),
    nextDue: at + Math.min(30, Math.pow(2, streak)) * DAY,
  }
}
