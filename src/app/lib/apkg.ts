// Reads an Anki deck package (.apkg): a zip holding the collection database and
// the media files. The database is walked directly (see sqlite.ts), notes are
// paired with their deck name, and a note's first picture can be fetched by
// file name, so picture-based cards can keep their image instead of arriving as
// an empty prompt.

import { firstImage } from './anki'
import { openSqlite } from './sqlite'
import { openZip } from './zip'

export type ApkgNote = { deck: string; front: string; back: string; tags: string; image: string | null }
export type Apkg = {
  collection: string
  notes: number
  hasMedia: boolean
  scan: (onNote: (note: ApkgNote) => void) => void
  media: (name: string) => Promise<Blob | null>
}

const COLLECTIONS = ['collection.anki21', 'collection.anki2']

export async function readApkg(file: Blob): Promise<Apkg> {
  const zip = await openZip(file)
  const collection = COLLECTIONS.find((name) => zip.has(name))
  if (!collection) {
    if (zip.has('collection.anki21b')) {
      throw new Error(
        'This package was exported for newer Anki only. Export it again with "Support older Anki versions" ticked, then import the new file.',
      )
    }
    throw new Error('That .apkg has no Anki collection inside.')
  }

  const db = openSqlite(await (await zip.blob(collection)).arrayBuffer())

  const deckNames = new Map<number, string>()
  db.scan('col', (row) => {
    if (Number(row[0]) !== 1) return
    const json = [row[10], row[9]].find((value) => typeof value === 'string') as string | undefined
    if (!json) return
    try {
      const decks = JSON.parse(json) as Record<string, { name?: string }>
      for (const [key, deck] of Object.entries(decks)) {
        if (deck && typeof deck.name === 'string') deckNames.set(Number(key), deck.name)
      }
    } catch {
      // An older or newer schema: deck names fall back to the AnKing group.
    }
  })

  // A note's deck comes from its cards: cards.nid -> cards.did.
  const noteDeck = new Map<number, number>()
  db.scan('cards', (row) => {
    const noteId = Number(row[1])
    const deckId = Number(row[2])
    if (!noteDeck.has(noteId)) noteDeck.set(noteId, deckId)
  })

  let mediaIndex = new Map<string, string>()
  if (zip.has('media')) {
    try {
      const media = JSON.parse(await (await zip.blob('media')).text()) as Record<string, string>
      mediaIndex = new Map(Object.entries(media).map(([index, name]) => [name, index]))
    } catch {
      // No readable media map: the text still imports, pictures do not.
    }
  }

  return {
    collection,
    notes: noteDeck.size,
    hasMedia: mediaIndex.size > 0,
    scan(onNote) {
      db.scan('notes', (row) => {
        const id = Number(row[0])
        const tags = typeof row[5] === 'string' ? row[5] : ''
        const fields = typeof row[6] === 'string' ? row[6].split('\x1f') : []
        const deckId = noteDeck.get(id)
        const front = fields[0] ?? ''
        const back = fields[1] ?? ''
        onNote({ deck: (deckId !== undefined ? deckNames.get(deckId) : undefined) ?? 'AnKing', front, back, tags, image: firstImage(front, back) })
      })
    },
    async media(name: string) {
      const index = mediaIndex.get(name)
      if (!index || !zip.has(index)) return null
      return zip.blob(index)
    },
  }
}
