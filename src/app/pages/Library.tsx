import { ArrowRight, BookOpen, Compass, FileUp, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'

import { DeckRow } from '../components/DeckCard'
import { ImportAnkiDialog } from '../components/ImportAnki'
import { Button, buttonClass, Dialog, EmptyState, Field, Input, Skeleton, Textarea, useFieldId, useToast } from '../components/ui'
import { parseCards } from '../lib/cards'
import { api, useApiMutation, useDecks, useMe } from '../lib/api'
import { TRACK, type Deck } from '../../shared/types'

const SECTIONS = ['Section I', 'Section II', 'Section III', 'AnKing', 'Your own']

function today() {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
}

export function Library() {
  const { data: me } = useMe()
  const { data, isLoading } = useDecks()
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const decks = data?.items ?? []
  const groups = SECTIONS.map((section) => ({ section, decks: decks.filter((d) => (d.section ?? 'Your own') === section) })).filter((g) => g.decks.length > 0)
  const due = decks.reduce((n, d) => n + d.dueCount, 0)
  // The card continues the last deck opened. The rest of the library keeps the
  // API's last-studied order, so pick the card locally.
  const next = [...decks].sort((a, b) => {
    const recency = (deck: Deck) => deck.lastAccessedAt ?? deck.lastStudiedAt ?? deck.updatedAt
    return recency(b) - recency(a)
  })[0]
  const nextHref = next ? (next.cardCount === 0 ? `/decks/${next.id}` : next.cardCount < 4 ? `/decks/${next.id}/flashcards` : `/decks/${next.id}/learn`) : ''
  const nextLabel = next ? (next.cardCount === 0 ? 'Open deck' : next.cardCount < 4 ? 'Review flashcards' : 'Start session') : ''
  const first = me?.user.name?.split(' ')[0]
  const hour = new Date().getHours()

  return (
    <div>
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-line pb-6">
        <div>
          <p className="text-[12px] font-medium text-muted">{today()}</p>
          <h1 className="mt-1 font-serif text-[34px] font-semibold leading-[1.05] sm:text-[40px]">
            {hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}
            {first ? `, ${first}` : ''}
          </h1>
          <p className="mt-2 text-[14px] text-muted">{due > 0 ? `${due} ${due === 1 ? 'card is' : 'cards are'} due for review.` : 'Nothing due. A good day to learn something new.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setImporting(true)}>
            <FileUp />
            Import Anki
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus />
            New deck
          </Button>
        </div>
      </header>

      {next && (
        <section className="mt-6 grid border border-line bg-surface sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="p-5 sm:p-6">
            <p className="text-[11.5px] font-semibold text-muted">{next.cardCount === 0 ? 'New deck' : next.dueCount > 0 ? 'Next up' : 'Keep it fresh'}</p>
            <h2 className="mt-1 font-serif text-[26px] font-semibold leading-tight">{next.title}</h2>
            <p className="mt-1.5 text-[13.5px] text-muted">
              {next.cardCount === 0
                ? 'No cards yet'
                : `${next.dueCount > 0 ? `${next.dueCount} cards due` : `${next.cardCount} cards`} · about ${Math.max(2, Math.ceil((next.dueCount || next.cardCount) / 5))} minutes`}
            </p>
            <Link to={nextHref} className={buttonClass({ variant: 'primary', className: 'mt-5' })}>
              {nextLabel}
              <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="flex items-end justify-between gap-6 border-t border-line px-5 py-4 sm:min-w-[220px] sm:flex-col sm:items-start sm:justify-end sm:border-l sm:border-t-0 sm:px-7 sm:py-6">
            <div>
              <p className="highlight inline-block font-serif text-[52px] font-semibold leading-none tabular-nums">{due}</p>
              <p className="mt-1 text-[11.5px] font-medium text-muted">cards due today</p>
            </div>
            <p className="text-[11.5px] leading-relaxed text-faint sm:max-w-[150px]">{due > 0 ? 'Spacing works best in short, regular sessions.' : 'All caught up.'}</p>
          </div>
        </section>
      )}

      <Link to="/guide" className="group mt-3 flex items-center gap-2.5 border-b border-line py-3 text-[13.5px]">
        <Compass className="size-4 shrink-0 text-accent" />
        <span className="font-semibold">How to study for {TRACK}</span>
        <span className="hidden text-muted md:inline">Start early, annotate, test, prime, review.</span>
        <ArrowRight className="ml-auto size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg" />
      </Link>

      {groups.map((group) => (
        <section key={group.section} className="mt-8">
          <div className="flex items-baseline justify-between border-b-[1.5px] border-fg pb-1.5">
            <h2 className="font-serif text-[20px] font-semibold">{group.section}</h2>
            <span className="text-[11.5px] tabular-nums text-muted">
              {group.decks.length} {group.decks.length === 1 ? 'deck' : 'decks'}
            </span>
          </div>
          <div>
            {group.decks.map((d) => (
              <DeckRow key={d.id} deck={d} />
            ))}
          </div>
        </section>
      ))}

      {isLoading && (
        <div className="mt-8 flex flex-col gap-2 border-t border-line pt-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[54px]" />)}
        </div>
      )}

      {!isLoading && (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 border border-dashed border-line-strong text-[13.5px] font-semibold text-muted transition-colors hover:border-fg hover:text-fg"
        >
          <Plus className="size-4" />
          New deck
        </button>
      )}

      {data && decks.length === 0 && (
        <div className="mt-8">
          <EmptyState icon={<BookOpen />} title="Your library is empty" description="Create a deck and add a few cards to get started." />
        </div>
      )}

      <NewDeckDialog open={creating} onClose={() => setCreating(false)} />
      <ImportAnkiDialog open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}
function FieldTextarea(props: React.ComponentPropsWithoutRef<typeof Textarea>) {
  const id = useFieldId()
  return <Textarea id={id} {...props} />
}

export function NewDeckDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [cardsText, setCardsText] = useState('')
  const create = useApiMutation(
    () => api<{ deck: Deck }>('/decks', { method: 'POST', json: { title, description, cards: parseCards(cardsText) } }),
    ['decks', 'me'],
    {
      onSuccess: (result) => {
        toast('Deck created')
        onClose()
        setTitle('')
        setDescription('')
        setCardsText('')
        navigate(`/decks/${result.deck.id}`)
      },
    },
  )
  const parsed = parseCards(cardsText)

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate(undefined)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New deck"
      width={520}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="new-deck" loading={create.isPending} disabled={!title.trim()}>
            Create{parsed.length > 0 ? ` with ${parsed.length} cards` : ''}
          </Button>
        </>
      }
    >
      <form id="new-deck" onSubmit={submit} className="grid gap-4">
        <Field label="Title">
          <FieldInput required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Renal physiology" />
        </Field>
        <Field label="Description">
          <FieldInput value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" />
        </Field>
        <Field label="Cards" hint="One per line, term and definition separated by a dash, colon or tab. You can also add them later.">
          <FieldTextarea value={cardsText} onChange={(e) => setCardsText(e.target.value)} placeholder={'Loop diuretics - inhibit NKCC2 in the thick ascending limb\nThiazides - inhibit NCC in the distal convoluted tubule'} className="min-h-[120px] font-mono text-[13px]" />
        </Field>
        {create.error && <p className="text-[13px] text-danger">{create.error.message}</p>}
      </form>
    </Dialog>
  )
}
