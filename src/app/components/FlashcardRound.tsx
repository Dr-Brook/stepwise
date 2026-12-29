import { AnimatePresence, motion } from 'motion/react'
import { Check, RotateCcw, X } from 'lucide-react'
import { useEffect, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router'

import { useRecorder } from '../lib/recorder'
import { cx } from '../lib/cx'
import type { Card, SessionResult } from '../../shared/types'
import { StudyFrame } from './Shell'
import { Summary } from './Summary'

/** A round of flashcards: one deck's, or with a null `deckId` one that mixes decks. */
export function FlashcardRound({
  cards: order,
  title,
  deckId,
  onAgain,
  back,
  deckName,
}: {
  cards: Card[]
  title: string
  deckId: string | null
  onAgain: () => void
  back: { to: string; label: string }
  /** Names a card's deck. Shown with the answer only, since it can be a hint. */
  deckName?: (deckId: string) => string | undefined
}) {
  const navigate = useNavigate()
  const [flipped, setFlipped] = useState(false)
  // Whether this card's answer has been seen; only then can it be marked.
  const [revealed, setRevealed] = useState(false)
  const [results, setResults] = useState<SessionResult[]>([])
  const [direction, setDirection] = useState<1 | -1>(1)
  const [ended, setEnded] = useState(false)
  const recorder = useRecorder(deckId, deckId === null ? 'review' : 'flashcards', results)

  const index = results.length
  const card: Card | undefined = order[index]
  const done = ended || index >= order.length

  function flip() {
    setFlipped((f) => !f)
    setRevealed(true)
  }

  function answer(correct: boolean) {
    if (!card || !revealed) return
    setDirection(correct ? 1 : -1)
    // Two events before a render would otherwise mark this card twice.
    setResults((r) => (r.length === index ? [...r, { cardId: card.id, correct }] : r))
    setFlipped(false)
    setRevealed(false)
  }

  /** The buttons under the card. From the keyboard, one pressed too early shows the answer. */
  function mark(e: MouseEvent<HTMLButtonElement>, correct: boolean) {
    const fromKeyboard = e.detail === 0
    // Hand the keyboard back to the shortcuts after a mouse click.
    if (!fromKeyboard) e.currentTarget.blur()
    if (revealed) answer(correct)
    else if (fromKeyboard) flip()
  }

  function restart() {
    recorder.reset()
    setResults([])
    setFlipped(false)
    setRevealed(false)
    setEnded(false)
    onAgain()
  }

  // Leaving part-way keeps the answers already given.
  function exit() {
    if (results.length > 0 && !done) setEnded(true)
    else navigate(back.to)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (done) return
      if (e.key === ' ' || e.key === 'Enter') {
        if (e.repeat) return e.preventDefault()
        // A focused control does its own job.
        if (e.target instanceof Element && e.target.closest('button, a')) return
        e.preventDefault()
        flip()
      }
      if (e.repeat) return
      if (e.key === 'ArrowRight') answer(true)
      if (e.key === 'ArrowLeft') answer(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const known = results.filter((r) => r.correct).length

  return (
    <StudyFrame
      title={title}
      progress={order.length ? Math.min(1, index / order.length) : 0}
      onExit={exit}
      right={!done && <span className="text-[13px] tabular-nums text-muted">{Math.min(index + 1, order.length)} of {order.length}</span>}
    >
      {done ? (
        <Summary results={results} recorder={recorder} onAgain={restart} back={back} />
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-line pb-2 text-[11.5px] font-semibold">
            <span className="tabular-nums text-danger">{results.length - known} still learning</span>
            <span className="tabular-nums text-success">{known} known</span>
          </div>

          <div className="relative mt-5 flex-1 [perspective:1600px]" style={{ minHeight: 360 }}>
            <AnimatePresence initial={false} custom={direction} mode="popLayout">
              {card && (
                <motion.button
                  key={card.id}
                  type="button"
                  custom={direction}
                  onClick={flip}
                  variants={{ exit: (d: number) => ({ opacity: 0, x: d * 160, rotate: d * 4, transition: { duration: 0.3 } }) }}
                  initial={{ opacity: 0, x: 0, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit="exit"
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="preserve-3d absolute inset-0 w-full cursor-pointer text-left"
                  aria-label={flipped ? `Definition: ${card.definition}. Flip to show the term.` : `Term: ${card.term}. Flip to show the definition.`}
                >
                  <motion.div animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} className="preserve-3d relative size-full">
                    <Face label="Term" hidden={flipped} className="border-t-[3px] border-t-accent bg-surface">
                      {card.hasImage && <img src={`/api/decks/${card.deckId}/cards/${card.id}/image`} alt="" className="mb-6 max-h-[180px] rounded-[3px] border border-line object-cover" />}
                      <p className="text-balance text-center font-serif text-[34px] font-semibold leading-[1.12] sm:text-[46px]">{card.term}</p>
                    </Face>
                    <Face label="Definition" hidden={!flipped} className="border-t-[3px] border-t-mark bg-fg text-surface [transform:rotateY(180deg)]">
                      <p className="text-balance text-center font-serif text-[22px] font-medium leading-[1.35] sm:text-[28px]">{card.definition}</p>
                      {deckName?.(card.deckId) && <p className="mt-6 text-center text-[12px] font-medium opacity-60">{deckName(card.deckId)}</p>}
                    </Face>
                  </motion.div>
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <button type="button" onClick={(e) => mark(e, false)} aria-disabled={!revealed} className="aria-disabled:cursor-default aria-disabled:opacity-45 inline-flex h-12 items-center justify-center gap-2 rounded-[4px] border border-danger/45 bg-surface text-[13.5px] font-semibold text-danger transition-colors hover:border-danger hover:bg-danger-soft">
              <X className="size-4" />
              Still learning
            </button>
            <button type="button" onClick={flip} aria-label="Flip" className="grid size-12 place-items-center rounded-[4px] border border-line-strong bg-surface text-muted transition-colors hover:border-fg hover:text-fg">
              <RotateCcw className="size-4" />
            </button>
            <button type="button" onClick={(e) => mark(e, true)} aria-disabled={!revealed} className="aria-disabled:cursor-default aria-disabled:opacity-45 inline-flex h-12 items-center justify-center gap-2 rounded-[4px] border border-success/45 bg-surface text-[13.5px] font-semibold text-success transition-colors hover:border-success hover:bg-success-soft">
              <Check className="size-4" />
              Got it
            </button>
          </div>
          <p className="mt-3 text-center text-[11.5px] text-faint">{revealed ? 'Left arrow: still learning · Right arrow: got it' : 'Recall the answer, then press Space to check it'}</p>
        </div>
      )}
    </StudyFrame>
  )
}

function Face({ label, className, children, hidden }: { label: string; className?: string; children: React.ReactNode; hidden?: boolean }) {
  return (
    <div aria-hidden={hidden} className={cx('backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-[10px] border border-line p-7 sm:p-12', className)}>
      <span className="absolute left-5 top-4 text-[10.5px] font-semibold opacity-60">{label}</span>
      {children}
    </div>
  )
}
