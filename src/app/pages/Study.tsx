import { useMemo } from 'react'
import { Link } from 'react-router'

import { FlashcardRound } from '../components/FlashcardRound'
import { NothingToStudy, StudyLoading } from '../components/StudyState'
import { buttonClass } from '../components/ui'
import { useDecks, useMissed, useToday } from '../lib/api'
import { interleave } from '../lib/queue'
import { useRound } from '../lib/round'

function useDeckName() {
  const { data } = useDecks()
  const names = useMemo(() => new Map(data?.items.map((deck) => [deck.id, deck.title])), [data])
  return (id: string) => names.get(id)
}

/** The daily review: what is due across every deck, with today's new cards mixed in. */
export function StudyToday() {
  const { data, isFetching, error } = useToday()
  const { items, ready, redraw } = useRound('today', isFetching ? undefined : data?.cards, interleave)
  const deckName = useDeckName()
  const back = { to: '/', label: 'Back to library' }

  if (!data || !ready) return <StudyLoading error={error} back={back} />
  if (items.length === 0) {
    return (
      <NothingToStudy
        title="All caught up"
        detail={data.unseen > 0 ? `Nothing is due, and you have met today’s limit of new cards. ${data.unseen} are still to come.` : 'Nothing is due, and you have seen every card in your library.'}
        back={back}
      >
        {data.unseen > 0 && (
          <Link to="/settings" className={buttonClass({ variant: 'primary' })}>
            Change the limit
          </Link>
        )}
      </NothingToStudy>
    )
  }
  return <FlashcardRound cards={items} title="Study today" deckId={null} onAgain={redraw} back={back} deckName={deckName} />
}

/** The cards missed most, whichever deck they are in. */
export function StudyMissed() {
  const { data, isFetching, error } = useMissed()
  const { items, ready, redraw } = useRound('missed', isFetching ? undefined : data?.cards, interleave)
  const deckName = useDeckName()
  const back = { to: '/stats', label: 'Back to progress' }

  if (!data || !ready) return <StudyLoading error={error} back={back} />
  if (items.length === 0) return <NothingToStudy title="No missed cards" detail="Cards you miss are listed here until you have mastered them." back={back} />
  return <FlashcardRound cards={items} title="Most missed" deckId={null} onAgain={redraw} back={back} deckName={deckName} />
}
