import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import { StudyFrame } from '../components/Shell'
import { Summary } from '../components/Summary'
import { shuffle } from '../lib/random'
import { NothingToStudy, StudyLoading } from '../components/StudyState'
import { useDeck } from '../lib/api'
import { useRecorder } from '../lib/recorder'
import { useRound } from '../lib/round'
import { cx } from '../lib/cx'
import type { Card, SessionResult } from '../../shared/types'

const PAIRS = 6

type Tile = { key: string; cardId: string; text: string; side: 'term' | 'definition' }

function buildTiles(cards: Card[]): Tile[] {
  const chosen = shuffle(cards).slice(0, Math.min(PAIRS, cards.length))
  return shuffle(
    chosen.flatMap((c) => [
      { key: `${c.id}-t`, cardId: c.id, text: c.term, side: 'term' as const },
      { key: `${c.id}-d`, cardId: c.id, text: c.definition, side: 'definition' as const },
    ]),
  )
}

export function Match() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, isFetching, error } = useDeck(id)
  const { items: tiles, ready, redraw } = useRound(String(id), isFetching ? undefined : data?.cards, buildTiles)
  const [selected, setSelected] = useState<string | null>(null)
  const [matched, setMatched] = useState<Set<string>>(new Set())
  const [wrong, setWrong] = useState<string[]>([])
  // One result per card, in the order they were settled: a miss on the first wrong
  // pairing, otherwise a match.
  const [results, setResults] = useState<SessionResult[]>([])
  const recorder = useRecorder(id ?? '', 'match', results)
  const [startedAt, setStartedAt] = useState(Date.now())
  const [elapsed, setElapsed] = useState(0)
  const [ended, setEnded] = useState(false)
  const done = ended || (tiles.length > 0 && matched.size === tiles.length)

  useEffect(() => {
    if (done || !ready) return
    const t = window.setInterval(() => setElapsed(Date.now() - startedAt), 100)
    return () => window.clearInterval(t)
  }, [done, ready, startedAt])

  function settle(cardIds: string[], correct: boolean) {
    setResults((r) => [...r, ...[...new Set(cardIds)].filter((cardId) => !r.some((x) => x.cardId === cardId)).map((cardId) => ({ cardId, correct }))])
  }

  function tap(tile: Tile) {
    if (matched.has(tile.key) || wrong.length) return
    if (!selected) return setSelected(tile.key)
    if (selected === tile.key) return setSelected(null)
    const other = tiles.find((t) => t.key === selected)!
    if (other.cardId === tile.cardId && other.side !== tile.side) {
      // The last pair is the only one left, so matching it shows nothing.
      if (tiles.length - matched.size > 2) settle([tile.cardId], true)
      setMatched((m) => new Set([...m, selected, tile.key]))
      setSelected(null)
    } else {
      setWrong([selected, tile.key])
      settle([other.cardId, tile.cardId], false)
      window.setTimeout(() => {
        setWrong([])
        setSelected(null)
      }, 500)
    }
  }

  function restart() {
    recorder.reset()
    redraw()
    setEnded(false)
    setSelected(null)
    setMatched(new Set())
    setWrong([])
    setResults([])
    setStartedAt(Date.now())
    setElapsed(0)
  }

  const back = { to: `/decks/${id}`, label: 'Back to deck' }
  if (!data || !ready) return <StudyLoading error={error} back={back} />
  if (tiles.length < 6) return <NothingToStudy title="Not enough cards" detail="Match needs at least 3 cards." back={back} />

  const seconds = (elapsed / 1000).toFixed(1)

  function exit() {
    if (results.length > 0 && !done) setEnded(true)
    else navigate(`/decks/${id}`)
  }

  return (
    <StudyFrame
      title={data.deck.title}
      progress={tiles.length ? matched.size / tiles.length : 0}
      onExit={exit}
      right={<span className="text-[14px] font-semibold tabular-nums">{seconds}s</span>}
    >
      {done ? (
        <Summary
          results={results}
          recorder={recorder}
          onAgain={restart}
          back={back}
          extra={
            <>
              <p className="mt-2 font-serif text-[22px] font-semibold tabular-nums">{(elapsed / 1000).toFixed(1)} seconds</p>
              {results.length * 2 < matched.size && <p className="mt-1 text-[12.5px] text-muted">The last pair is not scored, since it was the only one left.</p>}
            </>
          }
        />
      ) : (
        <div className="flex flex-1 flex-col">
          <p className="text-center text-[12.5px] text-muted">Tap a term, then its definition</p>
          <div className="mt-4 flex flex-1 flex-col justify-center sm:mt-5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
              <AnimatePresence>
                {tiles.map((tile) => {
                  const isMatched = matched.has(tile.key)
                  const isSelected = selected === tile.key
                  const isWrong = wrong.includes(tile.key)
                  return (
                    <motion.button
                      key={tile.key}
                      type="button"
                      layout
                      onClick={() => tap(tile)}
                      disabled={isMatched}
                      animate={isMatched ? { opacity: 0, scale: 0.85 } : isWrong ? { x: [0, -6, 6, -4, 4, 0] } : { opacity: 1, scale: 1, x: 0 }}
                      transition={isWrong ? { duration: 0.35 } : { duration: 0.3 }}
                      className={cx(
                        'flex min-h-[84px] items-center justify-center rounded-[6px] border bg-surface p-2.5 text-center text-[12.5px] font-medium leading-snug transition-colors sm:min-h-[128px] sm:p-4 sm:text-[13.5px]',
                        isSelected ? 'border-fg bg-mark/40' : isWrong ? 'border-danger bg-danger-soft' : 'border-line hover:border-fg',
                        tile.side === 'definition' && 'font-normal text-muted',
                        isMatched && 'pointer-events-none',
                      )}
                    >
                      {tile.text}
                    </motion.button>
                  )
                })}
              </AnimatePresence>
            </div>
          </div>
        </div>
      )}
    </StudyFrame>
  )
}
