import { motion } from 'motion/react'
import { ArrowRight, Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import { StudyFrame } from '../components/Shell'
import { Summary } from '../components/Summary'
import { NothingToStudy, StudyLoading } from '../components/StudyState'
import { Button } from '../components/ui'
import { useDeck } from '../lib/api'
import { buildQuestions } from '../lib/question'
import { useRecorder } from '../lib/recorder'
import { useRound } from '../lib/round'
import { cx } from '../lib/cx'
import type { SessionResult } from '../../shared/types'

export function Learn() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data, isFetching, error } = useDeck(id)
  // Vignettes belong to the starter content; a learner's own card keeps its wording.
  const { items: questions, ready, redraw } = useRound(String(id), isFetching ? undefined : data?.cards, (cards) => buildQuestions(cards, Boolean(data?.deck.section?.startsWith('Section'))))
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [results, setResults] = useState<SessionResult[]>([])
  const [ended, setEnded] = useState(false)
  const recorder = useRecorder(id ?? '', 'learn', results)

  const question = questions[index]
  const done = ready && (ended || index >= questions.length)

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
    recorder.reset()
    redraw()
    setEnded(false)
    setIndex(0)
    setPicked(null)
    setResults([])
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

  const back = { to: `/decks/${id}`, label: 'Back to deck' }
  if (!data || !ready) return <StudyLoading error={error} back={back} />
  if (questions.length < 4) return <NothingToStudy title="Not enough cards" detail="Learn needs at least 4 cards to offer a choice of answers." back={back} />

  const score = results.filter((r) => r.correct).length
  const labels = (options: { label: string }[]) => options.map((o) => o.label).join(', ')
  const others = question ? question.options.filter((_, i) => i !== question.answer) : []

  return (
    <StudyFrame
      title={data.deck.title}
      progress={questions.length ? index / questions.length : 0}
      onExit={exit}
      right={!done && <span className="text-[13px] tabular-nums text-muted">{score} correct</span>}
    >
      {done ? (
        <Summary results={results} recorder={recorder} onAgain={restart} back={back} />
      ) : (
        <>
          {question && (
            <motion.div key={question.card.id + index} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="flex flex-1 flex-col">
              <div className="flex min-h-[196px] flex-col items-center justify-center border border-line border-t-[3px] border-t-accent bg-surface p-6 sm:min-h-[260px] sm:p-8">
                <span className="text-[11px] font-semibold tabular-nums text-muted">
                  {index + 1} of {questions.length}
                </span>
                {question.card.hasImage && (!question.vignette || picked !== null) && <img src={`/api/decks/${data.deck.id}/cards/${question.card.id}/image`} alt="" className="mt-4 max-h-[140px] rounded-[3px] border border-line object-cover" />}
                {question.vignette ? (
                  <>
                    <p className="mt-4 max-w-[680px] text-pretty font-serif text-[20px] leading-[1.45] sm:text-[23px]">{question.prompt}</p>
                    <p className="mt-4 text-[14px] font-semibold">{question.ask}</p>
                  </>
                ) : (
                  <>
                    <p className="mt-4 text-balance text-center font-serif text-[30px] font-semibold leading-[1.12] sm:text-[42px]">{question.prompt}</p>
                    <p className="mt-3 text-center text-[12.5px] text-muted">{question.ask}</p>
                  </>
                )}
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
                            <span className={cx('block text-[13px] font-semibold', isAnswer ? 'text-success' : 'text-fg')}>{option.label}</span>
                            {option.detail && <span className={cx('mt-0.5 block text-[13.5px] leading-snug', isAnswer ? 'text-fg' : 'text-muted')}>{option.detail}</span>}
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
                    <p className="font-serif text-[18px] font-semibold leading-tight">{picked === question.answer ? 'Correct' : `Not quite — the answer is ${question.options[question.answer].label}`}</p>
                  </div>
                  <p className="mt-2.5 text-[14px] leading-relaxed text-muted">
                    <span className="font-semibold text-fg">{question.card.term}</span> — {question.card.definition}
                  </p>
                  <p className="mt-3 text-[13px] leading-relaxed text-muted">
                    {question.vignette
                      ? 'Each of the other options is shown with the presentation that would fit it.'
                      : picked === question.answer
                        ? `The other options are separate entries in this deck: ${labels(others)}.`
                        : `Your pick describes ${question.options[picked].label}. The other options are ${labels(question.options.filter((_, i) => i !== question.answer && i !== picked))}.`}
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
