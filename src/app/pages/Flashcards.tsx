import { Link, useParams, useSearchParams } from 'react-router'

import { FlashcardRound } from '../components/FlashcardRound'
import { NothingToStudy, StudyLoading } from '../components/StudyState'
import { buttonClass } from '../components/ui'
import { useDeck, useMe } from '../lib/api'
import { dueRound } from '../lib/queue'
import { shuffle } from '../lib/random'
import { useRound } from '../lib/round'

/** One deck's flashcards: what is due and today's new cards, or every card with ?all. */
export function Flashcards() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const all = params.has('all')
  const { data, isFetching, error } = useDeck(id)
  const { data: me } = useMe()
  // Wait for a refetch in progress: a round drawn from a cached deck would repeat
  // cards that were just answered.
  const { items, ready, redraw } = useRound(`${id}:${all}`, isFetching ? undefined : data?.cards, (cards) => (all ? shuffle(cards) : dueRound(cards, me?.newLeftToday ?? 0)))
  const back = { to: `/decks/${id}`, label: 'Back to deck' }

  if (!data || !ready) return <StudyLoading error={error} back={back} />
  if (items.length === 0) {
    const unseen = data.deck.newCount
    return (
      <NothingToStudy
        title={data.cards.length === 0 ? 'No cards yet' : 'Nothing due in this deck'}
        detail={data.cards.length === 0 ? 'Add a few cards to this deck first.' : unseen > 0 ? `You have met today’s limit of new cards. ${unseen} are still to come here.` : 'Every card here is waiting for its next review.'}
        back={back}
      >
        {data.cards.length > 0 && (
          <Link to="?all" replace className={buttonClass({ variant: 'primary' })}>
            Study all {data.cards.length} cards
          </Link>
        )}
      </NothingToStudy>
    )
  }
  return <FlashcardRound key={String(all)} cards={items} title={data.deck.title} deckId={data.deck.id} onAgain={redraw} back={back} />
}
