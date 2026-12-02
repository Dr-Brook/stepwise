# Content rules

These rules govern every piece of study material in this app — cards, decks and
guide chapters — whether it already exists or is added later. They come from
First Aid's “How to Use This Book” and “Guide to Efficient Exam Preparation”
(Section I), which is the standard for how material is prepared here.

## Sourcing

- Every fact, number, range, percentage, timing and piece of advice must come
  from a supplied section of the book. Do not invent figures, thresholds or
  study claims, and do not add mechanisms or explanations the text does not give.
- Paraphrase for length and clarity, but keep the book's meaning and its
  qualifiers (“may”, “usually”, “approximately”).
- Keep units as supplied. Where the book gives conventional and SI values, keep
  both. Keep asterisks and footnotes that carry meaning.
- Cite the source section in the chapter footer. Mark app-specific framing as
  such rather than presenting it as the book's claim.

## Cards

- One prompt, one answer. The answer never appears on the question side.
- Retrieval first: the learner must produce or choose the answer before it is
  revealed.
- High yield only: exam-relevant associations, classic presentations and the
  facts the book marks as commonly tested. Leave out trivia and material the
  blueprint rarely tests.
- Curated, not dumped. A dozen cards per topic is the norm; never build
  fifty-cards-per-lecture decks.
- Keep a card's wording consistent with its chapter so the two can be studied
  together.

## Study mechanics

The app must keep behaving the way the Guide says studying works:

- Practice testing: Flashcards reveal only after the attempt, Learn is
  one-best-answer multiple choice, Match is unaided recall.
- Spacing: mastery and due dates come from recorded attempts; no card is
  mastered from a single exposure.
- Interleaving: rounds shuffle cards; do not serve a whole subtopic in sequence.
- No penalty for guessing, and no question may require an answer to advance.

## Guide chapters

- One chapter per book topic, in book order, with a stable slug.
- Mirror the source's headings and its tables; do not merge or reorder topics.
- End with the provenance line naming the section the chapter came from.
- No editorial additions: no extra tips, efficacy claims or schedules that the
  text does not contain.

## Before calling content done

- Check every number against the supplied text.
- Remove anything not supplied.
- Prune cards the new section shows to be low yield.
- Run `bun run typecheck` and `bun run build`.

## Commits

- No tool or AI credit in commit messages: no credit line for the
  assistant and no co-author trailer.
