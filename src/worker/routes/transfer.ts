import { Hono } from 'hono'

import type { BackupImage, BackupRestoreResult, LibraryBackup, StudyMode } from '../../shared/types'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { MIXED } from '../record'

// Moving a library between deployments: the Freebuff site keeps its data in D1,
// the cPanel one in MySQL, so neither can read the other's database. Both run
// these same routes, so a signed-in learner exports JSON from one and imports it
// into the other. Ids are regenerated on import, which keeps a restore from
// colliding with decks that already exist.

export const transfer = new Hono<AppContext>()

const VERSION = 1
const MAX_DECKS = 5_000
const MAX_CARDS = 60_000
const MAX_IMAGE_CHARS = 24 * 1024 * 1024
const CHUNK = 40
const MODES = new Set<StudyMode>(['flashcards', 'learn', 'match', 'review'])

type Row = Record<string, unknown>

const text = (value: unknown, limit = 300): string => (typeof value === 'string' ? value.slice(0, limit).trim() : '')
const optionalText = (value: unknown, limit = 300): string | null => text(value, limit) || null
const count = (value: unknown): number => (Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : 0)
const optionalCount = (value: unknown): number | null => (value === null || value === undefined ? null : count(value))

function image(value: unknown): BackupImage | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Partial<BackupImage>
  if (typeof raw.data !== 'string' || raw.data.length === 0 || raw.data.length > MAX_IMAGE_CHARS) return undefined
  return { type: typeof raw.type === 'string' ? raw.type.slice(0, 64) : 'image/jpeg', data: raw.data }
}

/** Validates an uploaded backup and keeps only the fields the schema knows. */
export function parseBackup(input: unknown): LibraryBackup {
  if (!input || typeof input !== 'object') throw new Error('That file is not a Stepwise backup.')
  const raw = input as Partial<LibraryBackup>
  if (raw.version !== VERSION) throw new Error('That backup was made by a different version of Stepwise.')
  const decks = Array.isArray(raw.decks) ? raw.decks : []
  const cards = Array.isArray(raw.cards) ? raw.cards : []
  if (decks.length === 0) throw new Error('That backup has no decks in it.')
  if (decks.length > MAX_DECKS) throw new Error(`That backup has more than ${MAX_DECKS} decks.`)
  if (cards.length > MAX_CARDS) throw new Error(`That backup has more than ${MAX_CARDS} cards.`)

  return {
    version: VERSION,
    exportedAt: count(raw.exportedAt),
    decks: decks.map((deck, index) => ({
      id: text(deck.id, 64) || `deck-${index}`,
      title: text(deck.title, 80) || 'Untitled deck',
      description: optionalText(deck.description),
      section: optionalText(deck.section, 80),
      chapter: optionalText(deck.chapter, 80),
      topic: optionalText(deck.topic, 80),
      hue: count(deck.hue) || 250,
      createdAt: count(deck.createdAt),
      updatedAt: count(deck.updatedAt),
      lastAccessedAt: optionalCount(deck.lastAccessedAt),
      lastStudiedAt: optionalCount(deck.lastStudiedAt),
    })),
    cards: cards.map((card, index) => ({
      id: text(card.id, 64) || `card-${index}`,
      deckId: text(card.deckId, 64),
      term: text(card.term, 300),
      definition: text(card.definition, 600),
      position: count(card.position),
      createdAt: count(card.createdAt),
      ...(image(card.image) ? { image: image(card.image) } : {}),
    })),
    progress: (Array.isArray(raw.progress) ? raw.progress : []).map((entry) => ({
      cardId: text(entry.cardId, 64),
      deckId: text(entry.deckId, 64),
      correct: count(entry.correct),
      incorrect: count(entry.incorrect),
      streak: count(entry.streak),
      mastery: Math.min(100, count(entry.mastery)),
      nextDue: optionalCount(entry.nextDue),
      lastSeen: optionalCount(entry.lastSeen),
    })),
    sessions: (Array.isArray(raw.sessions) ? raw.sessions : [])
      .filter((session) => MODES.has(session.mode))
      .map((session) => ({
        id: text(session.id, 64),
        deckId: text(session.deckId, 64),
        mode: session.mode,
        score: count(session.score),
        total: count(session.total),
        durationMs: count(session.durationMs),
        createdAt: count(session.createdAt),
      })),
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function fromBase64(data: string): Uint8Array {
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

transfer.get('/export', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const [deckRows, cardRows, progressRows, sessionRows] = await db.batch([
    db.prepare(`SELECT * FROM decks WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT * FROM cards WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT * FROM card_progress WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT * FROM sessions WHERE owner_sub = ?`).bind(owner),
  ])

  const bucket = c.env.FILES
  let budget = MAX_IMAGE_CHARS
  let imagesSkipped = 0
  const cards: LibraryBackup['cards'] = []

  for (const row of cardRows.results as Row[]) {
    const card: LibraryBackup['cards'][number] = {
      id: String(row.id),
      deckId: String(row.deck_id),
      term: String(row.term ?? ''),
      definition: String(row.definition ?? ''),
      position: count(row.position),
      createdAt: count(row.created_at),
    }
    if (typeof row.image_key === 'string' && bucket) {
      const object = await bucket.get(row.image_key)
      if (object) {
        const encoded = toBase64(new Uint8Array(await new Response(object.body).arrayBuffer()))
        if (encoded.length <= budget) {
          budget -= encoded.length
          card.image = { type: object.httpMetadata?.contentType ?? 'image/jpeg', data: encoded }
        } else imagesSkipped++
      } else imagesSkipped++
    }
    cards.push(card)
  }

  const backup: LibraryBackup = {
    version: VERSION,
    exportedAt: now(),
    decks: (deckRows.results as Row[]).map((row) => ({
      id: String(row.id),
      title: String(row.title ?? ''),
      description: (row.description as string | null) ?? null,
      section: (row.section as string | null) ?? null,
      chapter: (row.chapter as string | null) ?? null,
      topic: (row.topic as string | null) ?? null,
      hue: count(row.hue),
      createdAt: count(row.created_at),
      updatedAt: count(row.updated_at),
      lastAccessedAt: optionalCount(row.last_accessed_at),
      lastStudiedAt: optionalCount(row.last_studied_at),
    })),
    cards,
    progress: (progressRows.results as Row[]).map((row) => ({
      cardId: String(row.card_id),
      deckId: String(row.deck_id),
      correct: count(row.correct),
      incorrect: count(row.incorrect),
      streak: count(row.streak),
      mastery: count(row.mastery),
      nextDue: optionalCount(row.next_due),
      lastSeen: optionalCount(row.last_seen),
    })),
    sessions: (sessionRows.results as Row[]).map((row) => ({
      id: String(row.id),
      deckId: String(row.deck_id),
      mode: row.mode as StudyMode,
      score: count(row.score),
      total: count(row.total),
      durationMs: count(row.duration_ms),
      createdAt: count(row.created_at),
    })),
  }
  if (imagesSkipped) backup.imagesSkipped = imagesSkipped
  return privateJson(c, backup)
})

transfer.post('/import', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const bucket = c.env.FILES

  let backup: LibraryBackup
  try {
    backup = parseBackup(await c.req.json())
  } catch (error) {
    return c.json({ error: error instanceof Error ? error.message : 'That file is not a Stepwise backup.' }, 400)
  }

  const t = now()
  const deckIds = new Map<string, string>()
  const cardIds = new Map<string, string>()
  const statements: D1PreparedStatement[] = []

  backup.decks.forEach((deck, index) => {
    const deckId = id()
    deckIds.set(deck.id, deckId)
    statements.push(
      db
        .prepare(
          `INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, last_studied_at, last_accessed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(deckId, owner, deck.title, deck.description, deck.section, deck.chapter, deck.topic, deck.hue, deck.lastStudiedAt, deck.lastAccessedAt ?? deck.lastStudiedAt, deck.createdAt || t + index, deck.updatedAt || deck.createdAt || t + index),
    )
  })

  let images = 0
  let skippedCards = 0
  for (const card of backup.cards) {
    const deckId = deckIds.get(card.deckId)
    if (!deckId || !card.term || !card.definition) {
      skippedCards++
      continue
    }
    const cardId = id()
    cardIds.set(card.id, cardId)
    let imageKey: string | null = null
    if (card.image && bucket) {
      try {
        const key = `${owner}/cards/${cardId}/${crypto.randomUUID()}`
        await bucket.put(key, fromBase64(card.image.data), { httpMetadata: { contentType: card.image.type } })
        imageKey = key
        images++
      } catch (error) {
        // Keep the card; a missing picture is better than a dropped card, but say
        // so rather than losing it silently.
        console.error('[transfer] could not store an imported image', error)
      }
    }
    statements.push(
      db
        .prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, image_key, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(cardId, owner, deckId, card.term, card.definition, imageKey, card.position, card.createdAt || t),
    )
  }

  let progress = 0
  for (const entry of backup.progress) {
    const cardId = cardIds.get(entry.cardId)
    const deckId = deckIds.get(entry.deckId)
    if (!cardId || !deckId) continue
    statements.push(
      db
        .prepare(
          `INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(cardId, owner, deckId, entry.correct, entry.incorrect, entry.streak, entry.mastery, entry.nextDue, entry.lastSeen),
    )
    progress++
  }

  let sessions = 0
  for (const session of backup.sessions) {
    const deckId = session.deckId === MIXED ? MIXED : deckIds.get(session.deckId)
    if (!deckId) continue
    statements.push(
      db
        .prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id(), owner, deckId, session.mode, session.score, session.total, session.durationMs, session.createdAt || t),
    )
    sessions++
  }

  for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK))

  const result: BackupRestoreResult = { decks: deckIds.size, cards: cardIds.size, progress, sessions, images, skippedCards }
  return privateJson(c, result, 201)
})
