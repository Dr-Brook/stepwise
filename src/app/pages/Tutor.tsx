import { ArrowUp, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { TutorMessage, TutorReply } from '../../shared/types'
import { Button, Card, Spinner } from '../components/ui'
import { ApiError, useMe, sendTutorMessage } from '../lib/api'
import { cx } from '../lib/cx'

const SUGGESTIONS = [
  'Quiz me on the cards I keep missing',
  'Explain one high-yield topic from my decks',
  'What should I study next, and why?',
]

export function Tutor() {
  const { data: me } = useMe()
  const [messages, setMessages] = useState<TutorMessage[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<{ message: string; hint?: string } | null>(null)
  const [used, setUsed] = useState<TutorReply['used'] | null>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, pending, failure])

  async function send(text: string) {
    const question = text.trim()
    if (!question || pending) return
    const asked: TutorMessage = { role: 'user', content: question }
    const next = [...messages, asked]
    setMessages(next)
    setDraft('')
    setFailure(null)
    setPending(true)
    try {
      const reply = await sendTutorMessage(next)
      setMessages([...next, { role: 'assistant', content: reply.reply }])
      setUsed(reply.used)
    } catch (error) {
      // Put the question back in the box so retrying is one keystroke, not a retype.
      setMessages(messages)
      setDraft(question)
      setFailure({ message: error instanceof Error ? error.message : 'The tutor did not answer.', hint: error instanceof ApiError ? error.hint : undefined })
    } finally {
      setPending(false)
    }
  }

  if (me && !me.capabilities.tutor) {
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Tutor</h1>
        <p className="mt-1 text-[14.5px] text-muted">A study coach that answers from your own cards and the guide.</p>
        <Card className="mt-6 p-5">
          <p className="text-[14.5px] font-semibold">The tutor needs an API key</p>
          <p className="mt-1.5 text-[14px] text-muted">
            Add these to the application environment — cPanel → Setup Node.js App → Environment variables, or a <code className="rounded bg-surface-2 px-1 py-0.5 text-[12.5px]">.env</code> file in the
            application root — then restart the app.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-tile bg-surface-2 p-3 text-[12.5px] leading-relaxed text-fg">
            {'TUTOR_API_KEY=<your provider key>\nTUTOR_MODEL=<chat model id>\nTUTOR_BASE_URL=https://api.fireworks.ai/inference/v1'}
          </pre>
          <p className="mt-3 text-[13px] text-faint">Any OpenAI-compatible provider works: change TUTOR_BASE_URL and TUTOR_MODEL. The key stays on the server; the browser never receives it.</p>
        </Card>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">Tutor</h1>
          <p className="mt-1 text-[14.5px] text-muted">Answers from your cards and the guide — and quizzes you back.</p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([])
              setFailure(null)
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-[13.5px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <Trash2 className="size-4" /> New conversation
          </button>
        )}
      </div>

      <Card className="mt-6 flex min-h-[520px] flex-col overflow-hidden p-0">
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {messages.length === 0 && !pending && (
            <div className="grid place-items-center px-2 py-8 text-center sm:py-14">
              <span className="grid size-12 place-items-center rounded-card bg-surface-2 text-accent">
                <Sparkles className="size-5" />
              </span>
              <p className="mt-4 text-[16px] font-semibold">What are we working on?</p>
              <p className="mt-1 max-w-[420px] text-[14px] text-muted">
                Ask about a card you keep missing, a mechanism that will not stick, or what to study next. The tutor sees your decks, your due cards and the app&apos;s guide.
              </p>
              <div className="mt-5 grid w-full max-w-[520px] gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void send(suggestion)}
                    className="rounded-control border border-line bg-surface px-3.5 py-2.5 text-left text-[13.5px] text-muted transition-colors hover:border-line-strong hover:text-fg"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <div key={index} className={cx('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div
                className={cx(
                  'max-w-[86%] whitespace-pre-wrap rounded-card px-3.5 py-2.5 text-[14px] leading-relaxed',
                  message.role === 'user' ? 'bg-accent text-white' : 'bg-surface-2 text-fg',
                )}
              >
                {message.content}
              </div>
            </div>
          ))}

          {pending && (
            <div className="flex items-center gap-2 pl-1 text-[13px] text-muted">
              <Spinner /> Thinking about your cards…
            </div>
          )}

          {failure && (
            <div className="rounded-tile border border-line bg-surface-2 p-3">
              <p className="text-[13.5px] font-medium text-fg">{failure.message}</p>
              {failure.hint && <p className="mt-1 text-[12.5px] leading-relaxed text-danger">{failure.hint}</p>}
            </div>
          )}

          <div ref={end} />
        </div>

        <form
          className="border-t border-line p-3 sm:p-4"
          onSubmit={(event) => {
            event.preventDefault()
            void send(draft)
          }}
        >
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send(draft)
                }
              }}
              rows={2}
              placeholder="Ask about a card, a mechanism, or what to study next…"
              className="max-h-40 min-h-[44px] flex-1 resize-none rounded-control border border-line-strong bg-surface px-3 py-2.5 text-[14px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-accent/15"
            />
            <Button type="submit" variant="primary" size="icon" disabled={!draft.trim() || pending} aria-label="Send">
              <ArrowUp />
            </Button>
          </div>
          <p className="mt-2 text-[12.5px] text-faint">
            {used ? `${Math.max(0, used.limit - used.count)} of ${used.limit} messages left today` : 'Enter to send · Shift+Enter for a new line'}
          </p>
        </form>
      </Card>
    </div>
  )
}
