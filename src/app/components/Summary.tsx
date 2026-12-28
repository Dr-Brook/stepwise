import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { recordSession, useInvalidate } from '../lib/api'
import { Button } from './ui'
import type { SessionResult, StudyMode } from '../../shared/types'

/** End-of-round screen. Records the session once, then shows the result. */
export function Summary({
  deckId,
  mode,
  results,
  startedAt,
  onAgain,
  extra,
}: {
  deckId: string
  mode: StudyMode
  results: SessionResult[]
  startedAt: number
  onAgain: () => void
  extra?: React.ReactNode
}) {
  const navigate = useNavigate()
  const invalidate = useInvalidate()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const correct = results.filter((r) => r.correct).length
  const accuracy = results.length ? Math.round((correct / results.length) * 100) : 0
  // Freeze the clock when the round ends; a live Date.now() would keep counting
  // while the result screen stays open.
  const [elapsedMs] = useState(() => Math.max(1000, Date.now() - startedAt))
  const elapsedSeconds = Math.round(elapsedMs / 1000)
  const duration = elapsedSeconds < 60 ? `${elapsedSeconds} ${elapsedSeconds === 1 ? 'second' : 'seconds'}` : `${Math.round(elapsedSeconds / 60)} ${Math.round(elapsedSeconds / 60) === 1 ? 'minute' : 'minutes'}`

  const [sessionId] = useState(() => crypto.randomUUID())
  const started = useRef(false)

  function save() {
    setError('')
    recordSession(sessionId, deckId, mode, results, elapsedMs)
      .then(() => {
        setSaved(true)
        // Refresh even if the learner has already left this screen.
        void invalidate('deck', 'decks', 'stats', 'me')
      })
      .catch((e: Error) => setError(e.message))
  }

  useEffect(() => {
    // Record exactly once for this set of results.
    if (started.current) return
    started.current = true
    save()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const headline = accuracy === 100 ? 'Perfect round' : accuracy >= 80 ? 'Nicely done' : accuracy >= 50 ? 'Getting there' : 'Keep going'

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="mx-auto flex w-full max-w-[520px] flex-1 flex-col items-center justify-center text-center">
      <div className="w-full max-w-[420px] border border-line bg-surface px-7 py-6 text-left">
        <div className="flex items-baseline justify-between border-b border-line pb-2">
          <p className="text-[11.5px] font-semibold text-muted">Round result</p>
          <p className="text-[11.5px] text-faint">
            {correct} of {results.length} correct
          </p>
        </div>
        <p className="mt-3 font-serif text-[64px] font-semibold leading-none tabular-nums">
          {accuracy}
          <span className="text-[22px] font-medium text-muted">%</span>
        </p>
        <div className="mt-4 h-[4px] bg-surface-2">
          <motion.div
            className={accuracy >= 80 ? 'h-full bg-success' : accuracy >= 50 ? 'h-full bg-warning' : 'h-full bg-danger'}
            initial={{ width: 0 }}
            animate={{ width: `${accuracy}%` }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
          />
        </div>
      </div>
      <h1 className="mt-6 font-serif text-[30px] font-semibold leading-tight">{headline}</h1>
      <p className="mt-1.5 text-[14px] text-muted">Finished in {duration}</p>
      {extra}
      <p className="mt-3 min-h-5 text-[13px] text-faint" role="status">
        {error ? (
          <span className="text-danger">
            Progress not saved: {error}{' '}
            <button type="button" onClick={save} className="font-semibold underline">
              Try again
            </button>
          </span>
        ) : saved ? (
          'Progress saved'
        ) : (
          'Saving progress'
        )}
      </p>
      <div className="mt-6 grid w-full grid-cols-2 gap-2">
        <Button onClick={() => navigate(`/decks/${deckId}`)}>Back to deck</Button>
        <Button variant="primary" onClick={onAgain}>
          Go again
        </Button>
      </div>
    </motion.div>
  )
}

