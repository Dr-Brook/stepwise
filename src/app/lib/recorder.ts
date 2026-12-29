import { useEffect, useRef, useState } from 'react'

import { recordAnswers, useInvalidate } from './api'
import type { SessionResult, StudyMode } from '../../shared/types'

const CHUNK = 200
const KEYS = ['deck', 'decks', 'stats', 'me', 'study']

type Round = { id: string; startedAt: number; results: SessionResult[]; sent: number; busy: boolean }
const newRound = (): Round => ({ id: crypto.randomUUID(), startedAt: Date.now(), results: [], sent: 0, busy: false })

export type Recorder = { saved: boolean; error: string; retry: () => void; reset: () => void; startedAt: number }

/**
 * Saves a round's answers as they are given, so closing the tab does not lose them.
 * `results` may only grow. Requests go one at a time, each saying how many answers
 * came before it, so nothing is lost or counted twice when one has to be repeated;
 * a failed save is tried again with the next answer.
 */
export function useRecorder(deckId: string | null, mode: StudyMode, results: SessionResult[]): Recorder {
  const invalidate = useInvalidate()
  const [round, setRound] = useState(newRound)
  const [saved, setSaved] = useState(0)
  const [error, setError] = useState('')
  const latest = useRef(invalidate)
  latest.current = invalidate

  async function flush(r: Round) {
    if (r.busy) return
    r.busy = true
    try {
      while (r.sent < r.results.length) {
        const next = r.results.slice(r.sent, r.sent + CHUNK)
        await recordAnswers(r.id, deckId, mode, next, r.sent, Math.max(1000, Date.now() - r.startedAt))
        r.sent += next.length
      }
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach the server.')
    } finally {
      r.busy = false
      setSaved(r.sent)
    }
  }

  useEffect(() => {
    round.results = results
    if (results.length > 0) void flush(round)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, round])

  // Leaving by any route: the library and deck pages must show the new due dates.
  useEffect(() => () => void latest.current(...KEYS), [])

  return {
    saved: results.length > 0 && round.sent >= results.length && saved >= results.length,
    error,
    retry: () => void flush(round),
    reset: () => {
      setRound(newRound())
      setSaved(0)
      setError('')
    },
    startedAt: round.startedAt,
  }
}
