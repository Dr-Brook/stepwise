import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import { readNote } from '../src/app/lib/anki'
import { readApkg } from '../src/app/lib/apkg'
import { openSqlite } from '../src/app/lib/sqlite'
import { openZip } from '../src/app/lib/zip'

const blob = (name: string) => new Blob([readFileSync(new URL(`./fixtures/${name}`, import.meta.url))])
const PACKAGES = ['anking-sample.apkg', 'anking-sample-stored.apkg']
const CARDIO = 'AnKing::Step 1::Zanki Step Decks::Zanki Cardiovascular::Cardio Auscultation Sounds'
const RENAL = 'AnKing::Step 1::Zanki Step Decks::Zanki Renal::Embryology'

test('the zip reader lists entries and inflates deflated and stored ones', async () => {
  for (const name of PACKAGES) {
    const zip = await openZip(blob(name))
    expect(zip.names).toContain('collection.anki21')
    expect(zip.has('media')).toBe(true)
    const media = JSON.parse(await (await zip.blob('media')).text()) as Record<string, string>
    expect(media['0']).toBe('pic1.png')
    expect((await zip.blob('0')).size).toBeGreaterThan(0)
  }
})

test('the sqlite reader walks the tables inside the package', async () => {
  const zip = await openZip(blob('anking-sample-stored.apkg'))
  const db = openSqlite(await (await zip.blob('collection.anki21')).arrayBuffer())
  expect(db.tables()).toEqual(expect.arrayContaining(['col', 'notes', 'cards']))
  const noteIds: number[] = []
  db.scan('notes', (row) => noteIds.push(Number(row[0])))
  expect(noteIds).toEqual([100, 101, 102, 103, 104])
})

test('apkg notes carry their deck path and resolve their media', async () => {
  for (const name of PACKAGES) {
    const apkg = await readApkg(blob(name))
    expect(apkg.collection).toBe('collection.anki21')
    expect(apkg.notes).toBe(5)
    expect(apkg.hasMedia).toBe(true)
    const notes = [] as ReturnType<typeof takeNote>[]
    apkg.scan((note) => notes.push(takeNote(note)))
    expect(notes.map((note) => note.deck)).toEqual([CARDIO, CARDIO, CARDIO, CARDIO, RENAL])
    expect(notes[0].front).toBe('Which valve closes first in systole?')
    expect(notes[2].tags).toContain('!DELETE')
    expect(notes[3].image).toBe('pic2.png')
    expect((await apkg.media('pic1.png'))?.size).toBeGreaterThan(0)
    expect(await apkg.media('missing.png')).toBeNull()
  }
})

test('apkg notes become the same cards and skips as a text export', async () => {
  const apkg = await readApkg(blob('anking-sample.apkg'))
  const cards: { deck: string; term: string; image: string | null }[] = []
  const skipped: string[] = []
  apkg.scan((note) => {
    const parsed = readNote({ deck: note.deck, front: note.front, back: note.back, tags: note.tags })
    if ('skipped' in parsed) {
      skipped.push(parsed.skipped)
      return
    }
    for (const card of parsed.cards) cards.push({ deck: note.deck, term: card.term, image: note.image })
  })

  expect(skipped).toEqual(['deleted', 'empty'])
  expect(cards.map((card) => card.term)).toEqual([
    'Which valve closes first in systole?',
    'Image question',
    'The ____ comes before the mesonephros',
    'The pronephros comes before the ____',
  ])
  expect(cards[1].image).toBe('pic1.png')
  expect(cards[2].deck).toBe(RENAL)
})

function takeNote(note: { deck: string; front: string; back: string; tags: string; image: string | null }) {
  return note
}
