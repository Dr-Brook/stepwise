import { hueFor, id } from './db'
import { decks, FILING, type SeedDeck } from './seed'

// A starter deck carries a fingerprint of everything a sync writes: its cards and
// its filing. When the content changes, the fingerprint stored on a learner's deck
// stops matching and that one deck is brought up to date in place. The deck's title
// and description stay the learner's, so they are neither fingerprinted nor written.
//
// A card's identity is its prompt. That is what lets a definition edit update the
// row a learner has been studying, so mastery, due dates and history stay attached.
// A hand-written id per card would also survive a reworded prompt, but it means an
// id on all 488 cards and one forgotten edit silently merges two cards' progress,
// so a reworded prompt is treated as a new card instead.
function fingerprint(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

function starterHash(deck: SeedDeck): string {
  const filing = FILING[deck.title]
  const cards = deck.cards.map(([term, definition]) => `${term}\u0000${definition}`).join('\u0001')
  const meta = [filing?.section, filing?.chapter, filing?.topic].join('\u0000')
  return fingerprint(`${cards}\u0002${meta}`)
}

// The two writers of starter cards — a fresh library, and a deck gaining a prompt —
// share one shape, so the column list lives in a single place.
function insertCard(db: D1Database, owner: string, deckId: string, term: string, definition: string, position: number, createdAt: number): D1PreparedStatement {
  return db
    .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, seed_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id(), owner, deckId, term, definition, position, term, createdAt)
}

// One starter with its filing resolved once, so no caller looks up FILING again.
type Starter = { deck: SeedDeck; hash: string; section: string | null; chapter: string | null; topic: string | null }

const STARTERS: Starter[] = decks.map((deck) => {
  const filing = FILING[deck.title]
  return {
    deck,
    hash: starterHash(deck),
    section: filing?.section ?? null,
    chapter: filing?.chapter ?? null,
    topic: filing?.topic ?? null,
  }
})
// Keyed by the starter's title, which is also the deck's seed key.
const STARTER_BY_TITLE = new Map(STARTERS.map((starter) => [starter.deck.title, starter]))

export async function seedUser(db: D1Database, owner: string) {
  const t = Date.now()
  const statements: D1PreparedStatement[] = []

  STARTERS.forEach(({ deck, hash, section, chapter, topic }, di) => {
    const deckId = id()
    const createdAt = t - (STARTERS.length - di) * 60_000
    statements.push(
      db
        .prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, seed_key, seed_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(deckId, owner, deck.title, deck.description, section, chapter, topic, hueFor(deck.title), deck.title, hash, createdAt, createdAt),
    )
    deck.cards.forEach(([term, definition], ci) => {
      statements.push(insertCard(db, owner, deckId, term, definition, ci, createdAt + ci))
    })
  })

  statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner))
  for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40))
}

export async function clearUser(db: D1Database, owner: string) {
  await db.batch(['sessions', 'card_progress', 'cards', 'decks'].map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)))
  await db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner).run()
}

type StarterDeckRow = { id: string; title: string; seed_key: string | null; seed_hash: string | null }
type StarterCardRow = { id: string; term: string; seed_key: string | null }

// Two loads of the app can ask for /api/me at the same time; without this, both
// would see the same stale fingerprint and insert the same new cards twice.
const syncing = new Map<string, Promise<void>>()

/**
 * Brings an account's starter decks up to the content they were shipped with,
 * touching only the decks whose content actually changed. Decks the learner made,
 * imported or renamed away from a starter title are left alone, and so is a
 * starter deck they deleted. Progress is kept: matching cards keep their ids. A
 * single card deleted out of a starter deck returns with the next content change,
 * and a prompt moved to a different starter deck starts over because a prompt only
 * identifies a card within its own deck.
 */
export function syncStarterDecks(db: D1Database, owner: string): Promise<void> {
  const running = syncing.get(owner)
  if (running) return running
  const task = syncDecks(db, owner).finally(() => syncing.delete(owner))
  syncing.set(owner, task)
  return task
}

async function syncDecks(db: D1Database, owner: string) {
  const rows = await db
    .prepare(`SELECT id, title, seed_key, seed_hash FROM decks WHERE owner_sub = ?`)
    .bind(owner)
    .all<StarterDeckRow>()
  for (const row of rows.results) {
    // A library seeded before this gate has no key yet; its title is the key.
    const starter = STARTER_BY_TITLE.get(row.seed_key ?? row.title)
    if (!starter) continue
    if (row.seed_hash === starter.hash) continue
    await syncDeck(db, owner, row, starter)
  }
}

async function syncDeck(db: D1Database, owner: string, deck: StarterDeckRow, starter: Starter) {
  const { deck: seed, hash } = starter
  const t = Date.now()
  const rows = await db
    .prepare(`SELECT id, term, seed_key FROM cards WHERE owner_sub = ? AND deck_id = ? ORDER BY created_at, id`)
    .bind(owner, deck.id)
    .all<StarterCardRow>()
  const existing = rows.results
  // The oldest row wins a repeated key: it is the one carrying the progress.
  const keyed = new Map<string, StarterCardRow>()
  for (const card of existing) if (card.seed_key && !keyed.has(card.seed_key)) keyed.set(card.seed_key, card)
  const unknown = existing.filter((card) => !card.seed_key)
  const prompts = new Set(seed.cards.map(([term]) => term))
  const used = new Set<string>()
  const statements: D1PreparedStatement[] = []
  // A deck from before this gate still holds prompts the content later folded
  // away. They are not the learner's, so adoption drops them; once the deck has a
  // key, an unkeyed card can only be one the learner wrote.
  const retired = deck.seed_key ? null : new Set(seed.retired ?? [])

  seed.cards.forEach(([term, definition], index) => {
    // The row this prompt created, else an unkeyed row with the same prompt —
    // which is how a library seeded before this gate adopts its own cards and
    // keeps their ids, so progress carries over.
    let row = keyed.get(term)
    if (!row) {
      const at = unknown.findIndex((card) => card.term === term)
      if (at >= 0) row = unknown.splice(at, 1)[0]
    }
    if (row) {
      used.add(row.id)
      statements.push(
        db.prepare(`UPDATE cards SET term = ?, definition = ?, position = ?, seed_key = ? WHERE owner_sub = ? AND id = ?`).bind(term, definition, index, term, owner, row.id),
      )
    } else {
      statements.push(insertCard(db, owner, deck.id, term, definition, index, t + index))
    }
  })

  // Anything the seed did not claim is gone: a keyed row lost its prompt or repeats
  // a row that kept it, and an unkeyed row either repeats a prompt the content owns
  // or was retired before this deck had a key. A card with wording of its own and no
  // key is the learner's and stays.
  for (const card of existing) {
    if (used.has(card.id)) continue
    const stale = Boolean(card.seed_key) || prompts.has(card.term) || retired?.has(card.term) === true
    if (!stale) continue
    statements.push(db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND card_id = ?`).bind(owner, card.id))
    statements.push(db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, card.id))
  }

  statements.push(
    db
      .prepare(`UPDATE decks SET seed_key = ?, seed_hash = ?, section = ?, chapter = ?, topic = ? WHERE owner_sub = ? AND id = ?`)
      .bind(seed.title, hash, starter.section, starter.chapter, starter.topic, owner, deck.id),
  )

  // A deck's rows are one transaction: the largest deck is 36 statements today.
  await db.batch(statements)
}
