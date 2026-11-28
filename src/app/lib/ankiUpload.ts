import { api, uploadCardImage } from './api'
import { deckParts, parseAnkiExport, parseAnkiStream, readNote, type ParsedCard, type SkipSample } from './anki'
import { readApkg, type ApkgNote } from './apkg'

// Writes an Anki import to the library. A deck can hold tens of thousands of
// cards, so cards are sent in batches: the API caps one request at 500 cards,
// and sending a whole medical-school deck in one body would fail long before a
// 1 GB export finished being read off disk.
//
// Two sources are supported: a text export, streamed off disk, and a .apkg,
// whose pictures are uploaded onto the cards they belong to (the app shows one
// image per card). `check*` runs the same pass without writing anything, so an
// export can be inspected — how many cards, how many rows dropped and why —
// before any deck is created.

const BATCH = 450
const IMAGE_LIMIT = 4 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }

export type ImportProgress = { cards: number; decks: number; images: number; deck: string }
export type ImportReport = {
  cards: number
  decks: number
  images: number
  imagesSkipped: number
  imageOnly: number
  skipped: number
  deleted: number
  empty: number
  duplicates: number
  samples: SkipSample[]
  stopped: boolean
  dryRun: boolean
}
export type ImportHooks = { onProgress?: (progress: ImportProgress) => void; shouldStop?: () => boolean }

type Skipped = { skipped: number; deleted: number; empty: number; samples: SkipSample[] }
type PendingCard = ParsedCard & { image?: File | null }

const emptySkips = (): Skipped => ({ skipped: 0, deleted: 0, empty: 0, samples: [] })

export async function importAnkiFile(file: File, hooks: ImportHooks = {}): Promise<ImportReport> {
  const upload = createUploader(hooks, false)
  const counts = await parseAnkiStream(file.stream(), (deck, cards) => upload.add(deck, cards))
  return upload.finish(counts)
}

export async function importAnkiText(text: string, hooks: ImportHooks = {}): Promise<ImportReport> {
  const upload = createUploader(hooks, false)
  const parsed = parseAnkiExport(text)
  for (const deck of parsed.decks) await upload.add(deck.name, deck.cards)
  return upload.finish({ skipped: parsed.skipped, deleted: parsed.deleted, empty: parsed.empty, samples: parsed.samples })
}

export async function scanAnkiFile(file: File, hooks: ImportHooks = {}): Promise<ImportReport | null> {
  const upload = createUploader(hooks, true)
  const counts = await parseAnkiStream(file.stream(), (deck, cards) => upload.add(deck, cards))
  return upload.finish(counts)
}

export async function importApkgFile(file: File, hooks: ImportHooks = {}, dryRun = false): Promise<ImportReport | null> {
  const upload = createUploader(hooks, dryRun)
  const skips = emptySkips()
  const apkg = await readApkg(file)
  const notes: ApkgNote[] = []
  apkg.scan((note) => notes.push(note))

  for (const note of notes) {
    if (hooks.shouldStop?.()) {
      upload.stop()
      break
    }
    const parsed = readNote({ deck: note.deck, front: note.front, back: note.back, tags: note.tags })
    if ('skipped' in parsed) {
      skips.skipped++
      if (parsed.skipped === 'deleted') skips.deleted++
      else skips.empty++
      if (note.image && parsed.skipped === 'empty') upload.countImageOnly()
      if (parsed.sample && skips.samples.length < 3) skips.samples.push(parsed.sample)
      continue
    }
    let image: File | null = null
    if (note.image) {
      const blob = await apkg.media(note.image)
      image = blob ? asImage(blob, note.image) : null
      if (!image) upload.countImageSkipped()
    }
    await upload.add(note.deck, parsed.cards.map((card) => ({ ...card, image })))
  }

  return upload.finish(skips)
}

/** A media file the card can show: an image type the app accepts, under 4 MB. */
function asImage(blob: Blob, name: string) {
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  const type = IMAGE_TYPES[extension]
  if (!type || blob.size > IMAGE_LIMIT) return null
  return new File([blob], name, { type })
}

function createUploader(hooks: ImportHooks, dryRun: boolean) {
  const deckIds = new Map<string, string>()
  const pending = new Map<string, PendingCard[]>()
  let cards = 0
  let decks = 0
  let images = 0
  let imagesSkipped = 0
  let imageOnly = 0
  let duplicates = 0
  let stopped = false

  const report = (name: string) => hooks.onProgress?.({ cards, decks, images, deck: deckParts(name).topic })

  async function flush(name: string) {
    const buffer = pending.get(name)
    if (!buffer?.length) return
    while (buffer.length > 0 && !stopped) {
      const { batch, dropped } = unique(buffer.splice(0, BATCH))
      duplicates += dropped
      if (batch.length === 0) continue
      const existing = deckIds.get(name)
      if (dryRun) {
        if (!existing) {
          deckIds.set(name, 'dry-run')
          decks++
        }
        cards += batch.length
        images += batch.filter((card) => card.image).length
        report(name)
        continue
      }
      const body = batch.map(({ term, definition }) => ({ term, definition }))
      let ids: string[]
      let deckId = existing
      if (deckId) {
        const result = await api<{ cards: string[] }>(`/decks/${deckId}/cards`, { method: 'POST', json: { cards: body } })
        ids = result.cards
      } else {
        const { chapter, topic } = deckParts(name)
        const result = await api<{ deck: { id: string }; cards: string[] }>('/decks', {
          method: 'POST',
          json: {
            title: topic.slice(0, 80),
            description: `Imported from your Anki export (${name}). Third-party cards, kept apart from the First Aid library.`,
            section: 'AnKing',
            chapter: chapter.slice(0, 80),
            topic: topic.slice(0, 80),
            cards: body,
          },
        })
        deckId = result.deck.id
        deckIds.set(name, deckId)
        ids = result.cards
        decks++
      }
      cards += batch.length
      for (let i = 0; i < batch.length; i++) {
        const image = batch[i].image
        if (!image) continue
        try {
          await uploadCardImage(deckId, ids[i], image)
          images++
        } catch {
          imagesSkipped++
        }
        report(name)
      }
      report(name)
      if (hooks.shouldStop?.()) stopped = true
    }
  }

  return {
    async add(name: string, incoming: PendingCard[]) {
      if (stopped) return
      const buffer = pending.get(name) ?? []
      buffer.push(...incoming)
      pending.set(name, buffer)
      if (buffer.length >= BATCH) await flush(name)
    },
    stop() {
      stopped = true
    },
    countImageSkipped() {
      imagesSkipped++
    },
    countImageOnly() {
      imageOnly++
    },
    async finish(counts: Skipped): Promise<ImportReport> {
      for (const name of [...pending.keys()]) {
        if (stopped) break
        if (hooks.shouldStop?.()) {
          stopped = true
          break
        }
        await flush(name)
      }
      return {
        cards,
        decks,
        images,
        imagesSkipped,
        imageOnly,
        skipped: counts.skipped + duplicates,
        deleted: counts.deleted,
        empty: counts.empty,
        duplicates,
        samples: counts.samples,
        stopped,
        dryRun,
      }
    },
  }
}

function unique(cards: PendingCard[]) {
  const seen = new Set<string>()
  let dropped = 0
  const batch = cards.filter((card) => {
    const key = card.term
    if (seen.has(key)) {
      dropped++
      return false
    }
    seen.add(key)
    return true
  })
  return { batch, dropped }
}
