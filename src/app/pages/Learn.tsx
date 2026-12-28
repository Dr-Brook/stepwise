import { motion } from 'motion/react'
import { ArrowRight, Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import { StudyFrame } from '../components/Shell'
import { Summary } from '../components/Summary'
import { shuffle } from '../lib/random'
import { Button, Spinner } from '../components/ui'
import { useDeck } from '../lib/api'
import { useRound } from '../lib/round'
import { cx } from '../lib/cx'
import type { Card, SessionResult } from '../../shared/types'

const ROUND = 10

type Question = { card: Card; options: { text: string; card: Card }[]; answer: number }

function buildRound(cards: Card[]): Question[] {
  // Weak and due cards first, then the rest, so each round targets what you
  // are most likely to forget.
  const now = Date.now()
  const prioritised = [...cards].sort((a, b) => {
    const dueA = a.progress.nextDue === null || a.progress.nextDue <= now ? 0 : 1
    const dueB = b.progress.nextDue === null || b.progress.nextDue <= now ? 0 : 1
    return dueA - dueB || a.progress.mastery - b.progress.mastery || Math.random() - 0.5
  })
  const chosen = shuffle(prioritised.slice(0, Math.min(ROUND, cards.length)))
  return chosen.map((card) => {
    const distractors = shuffle(cards.filter((c) => c.id !== card.id)).slice(0, 3)
    const options = shuffle([card, ...distractors]).map((c) => ({ text: c.definition, card: c }))
    return { card, options, answer: options.findIndex((o) => o.card.id === card.id) }
  })
}

export function Learn() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, isLoading } = useDeck(id)
  const { items: questions, redraw } = useRound(id, data?.cards, buildRound)
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [results, setResults] = useState<SessionResult[]>([])
  const [startedAt, setStartedAt] = useState(Date.now())
  const [ended, setEnded] = useState(false)

  const question = questions[index]
  const done = Boolean(data) && (ended || index >= questions.length)

  function pick(option: number) {
    if (picked !== null || !question) return
    setPicked(option)
    const correct = option === question.answer
    setResults((r) => [...r, { cardId: question.card.id, correct }])
  }

  // The explanation stays until the learner moves on, so a wrong answer can be
  // read rather than glimpsed.
  function next() {
      if (picked === null) return
    setPicked(null)
    setIndex((i) => i + 1)
  }

  function restart() {
    redraw()
    setEnded(false)
    setIndex(0)
    setPicked(null)
    setResults([])
    setStartedAt(Date.now())
  }

  // Leaving part-way keeps the answers already given.
  function exit() {
    if (results.length > 0 && !done) setEnded(true)
    else navigate(`/decks/${id}`)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done) return
      if (picked !== null && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        next()
        return
      }
      const n = Number(e.key)
      if (n >= 1 && n <= 4) pick(n - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (isLoading || !data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spinner />
      </div>
    )
  }

  const score = results.filter((r) => r.correct).length
  const others = question ? question.options.filter((_, i) => i !== question.answer).map((o) => o.card.term) : []

  return (
    <StudyFrame
      title={data.deck.title}
      progress={questions.length ? index / questions.length : 0}
      onExit={exit}
      right={!done && <span className="text-[13px] tabular-nums text-muted">{score} correct</span>}
    >
      {done ? (
        <Summary deckId={data.deck.id} mode="learn" results={results} startedAt={startedAt} onAgain={restart} />
      ) : (
        <>
          {question && (
            <motion.div key={question.card.id + index} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="flex flex-1 flex-col">
              <div className="flex min-h-[196px] flex-col items-center justify-center border border-line border-t-[3px] border-t-accent bg-surface p-6 sm:min-h-[260px] sm:p-8">
                <span className="text-[11px] font-semibold tabular-nums text-muted">
                  {index + 1} of {questions.length}
                </span>
                {question.card.hasImage && <img src={`/api/decks/${data.deck.id}/cards/${question.card.id}/image`} alt="" className="mt-4 max-h-[140px] rounded-[3px] border border-line object-cover" />}
                <p className="mt-4 text-balance text-center font-serif text-[30px] font-semibold leading-[1.12] sm:text-[42px]">{question.card.term}</p>
                <p className="mt-3 text-[12.5px] text-muted">Choose the definition</p>
              </div>
              <div className="mt-3.5 grid gap-2 sm:mt-4 sm:gap-2.5 sm:grid-cols-2">
                {question.options.map((option, i) => {
                  const isAnswer = i === question.answer
                  const isPicked = picked === i
                  const state = picked === null ? 'idle' : isAnswer ? 'correct' : isPicked ? 'wrong' : 'dim'
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => pick(i)}
                      disabled={picked !== null}
                      className={cx(
                        'flex min-h-[64px] items-center gap-3 rounded-[4px] border bg-surface px-3.5 py-2.5 text-left text-[14px] leading-snug transition-[border-color,background-color,opacity] duration-150 sm:min-h-[70px] sm:px-4 sm:py-3 sm:text-[14.5px]',
                        state === 'idle' && 'border-line hover:border-fg hover:bg-surface-2/50',
                        state === 'correct' && 'border-success bg-success-soft',
                        state === 'wrong' && 'border-danger bg-danger-soft',
                        state === 'dim' && 'border-line opacity-45',
                      )}
                    >
                      <span
                        className={cx(
                          'grid size-7 shrink-0 place-items-center rounded-[2px] border text-[12px] font-semibold',
                          state === 'correct' ? 'border-success bg-success text-white' : state === 'wrong' ? 'border-danger bg-danger text-white' : 'border-line-strong bg-surface text-muted',
                        )}
                      >
                        {state === 'correct' ? <Check className="size-4" /> : state === 'wrong' ? <X className="size-4" /> : i + 1}
                      </span>
                      <span className="flex-1">
                        {picked === null ? (
                          <span className="block">{option.text}</span>
                        ) : (
                          <>
                            <span className={cx('block text-[13px] font-semibold', isAnswer ? 'text-success' : 'text-fg')}>{option.card.term}</span>
                            <span className={cx('mt-0.5 block text-[13.5px] leading-snug', isAnswer ? 'text-fg' : 'text-muted')}>{option.text}</span>
                          </>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
              {picked !== null && (
                <div className={cx('mt-3 border border-line border-l-[3px] bg-surface p-4 sm:p-5', picked === question.answer ? 'border-l-success' : 'border-l-danger')}>
                  <div className="flex items-center gap-2.5">
                    <span className={cx('grid size-6 shrink-0 place-items-center rounded-[2px] text-white', picked === question.answer ? 'bg-success' : 'bg-danger')}>
                      {picked === question.answer ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                    </span>
                    <p className="font-serif text-[18px] font-semibold leading-tight">{picked === question.answer ? 'Correct' : `Not quite — the answer is ${question.card.term}`}</p>
                  </div>
                  <p className="mt-2.5 text-[14px] leading-relaxed text-muted">
                    <span className="font-semibold text-fg">{question.card.term}</span> — {question.card.definition}
                  </p>
                  <p className="mt-3 text-[13px] leading-relaxed text-muted">
                    {picked === question.answer
                      ? `The other options are separate entries in this deck: ${others.join(', ')}.`
                      : `Your pick describes ${question.options[picked].card.term}. The other options are ${question.options
                          .filter((_, i) => i !== question.answer && i !== picked)
                          .map((o) => o.card.term)
                          .join(', ')}.`}
                  </p>
                  {(data.deck.section || data.deck.topic) && (
                    <p className="mt-3 text-[12px] text-faint">
                      {[data.deck.section, data.deck.chapter, data.deck.topic].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <Button variant="primary" onClick={next} className="mt-4 w-full">
                    Next card
                    <ArrowRight />
                  </Button>
                </div>
              )}
              <p className="mt-4 text-center text-[11.5px] text-faint">{picked === null ? 'Press 1 to 4 to answer' : 'Press Enter to continue'}</p>
            </motion.div>
          )}
        </>
      )}
    </StudyFrame>
  )
}
