import { expect, test } from 'bun:test'
import { deckParts, parseAnkiExport, parseAnkiStream, type ParsedCard } from '../src/app/lib/anki'

// Columns: guid, notetype, deck, front, back, tags
const HEADER = ['#separator:tab', '#html:true', '#notetype column:2', '#deck column:3', '#tags column:6'].join('\n')

const ROWS = [
  ['g1', 'Basic', 'AnKing::Step 1::Zanki Step Decks::Zanki Cardiovascular::Cardio Auscultation Sounds', 'Which valve closes first in systole?', 'The mitral valve', '#AK_Step1'].join('\t'),
  ['g2', 'Cloze', 'AnKing::Step 1::Zanki Step Decks::Zanki Renal::Embryology', 'The {{c1::pronephros}} is followed by the {{c2::mesonephros}}.', 'Renal development in order', '#AK_Step1'].join('\t'),
  ['g3', 'Basic', 'AnKing::Step 1::Zanki Step Decks::Zanki Cardiovascular::Cardio Auscultation Sounds', '"<div>S1, S2 — what closes?"</div>', '"<b>AV</b> valves, then<br>semilunar valves"', '#AK_Step1'].join('\t'),
  ['g4', 'Basic', 'AnKing::Step 1::Zanki Step Decks::Zanki Respiratory::Physiology', 'Retired card', 'Should never import', '#AK_Step1 !DELETE'].join('\t'),
  ['g5', 'Basic', 'AnKing::Step 1::Zanki Step Decks::Zanki Respiratory::Physiology', 'Deck with an image and sound', '<img src="paste-1.jpg">[sound:heart.mp3]', '#AK_Step1'].join('\t'),
]
const EXPORT = `${HEADER}\n${ROWS.join('\n')}\n`

function streamOf(text: string, chunk: number | number[]) {
  const bytes = new TextEncoder().encode(text)
  const sizes = Array.isArray(chunk) ? chunk : [chunk]
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let offset = 0
      let i = 0
      while (offset < bytes.length) {
        const size = sizes[i % sizes.length] ?? 1
        controller.enqueue(bytes.slice(offset, offset + size))
        offset += size
        i++
      }
      controller.close()
    },
  })
}

async function streamParse(chunk: number | number[]) {
  const decks = new Map<string, ParsedCard[]>()
  const counts = await parseAnkiStream(streamOf(EXPORT, chunk), (deck, cards) => {
    const list = decks.get(deck) ?? []
    list.push(...cards)
    decks.set(deck, list)
  })
  return { decks: [...decks.entries()], counts }
}

const fromText = parseAnkiExport(EXPORT)

test('a text export is split into decks, one card per cloze deletion', () => {
  const byName = new Map(fromText.decks.map((deck) => [deck.name, deck.cards]))
  const auscultation = byName.get('AnKing::Step 1::Zanki Step Decks::Zanki Cardiovascular::Cardio Auscultation Sounds') ?? []
  expect(auscultation.map((card) => card.term)).toEqual(['Which valve closes first in systole?', 'S1, S2 — what closes?'])
  expect(auscultation[1].definition).toBe('AV valves, then semilunar valves')

  const embryology = byName.get('AnKing::Step 1::Zanki Step Decks::Zanki Renal::Embryology') ?? []
  expect(embryology).toHaveLength(2)
  expect(embryology[0].term).toBe('The ____ is followed by the mesonephros.')
  expect(embryology[0].definition).toContain('pronephros')
  expect(embryology[1].term).toBe('The pronephros is followed by the ____.')

  // !DELETE rows are dropped, and an empty card side produces nothing, and the
  // two reasons are counted separately so a big skip count can be explained.
  expect(fromText.skipped).toBe(2)
  expect(fromText.deleted).toBe(1)
  expect(fromText.empty).toBe(1)
  expect(fromText.duplicates).toBe(0)
  expect(fromText.samples.map((sample) => sample.reason)).toEqual(['deleted', 'empty'])
  expect(fromText.samples[0].front).toBe('Retired card')
})

test('streaming the same export gives the same cards however the bytes are chunked', async () => {
  const expected = fromText.decks.map((deck) => ({ name: deck.name, cards: deck.cards }))
  for (const chunk of [1, 2, 3, 7, 64, [5, 1, 2, 9, 3]]) {
    const { decks, counts } = await streamParse(chunk)
    const actual = decks
      .map(([name, cards]) => ({ name, cards }))
      .sort((a, b) => (a.name < b.name ? -1 : 1))
    const sorted = [...expected].sort((a, b) => (a.name < b.name ? -1 : 1))
    // Streaming does not dedupe across the whole deck, so compare the cards it
    // produced with the text parse's, in order.
    expect(actual.map((deck) => deck.name)).toEqual(sorted.map((deck) => deck.name))
    for (const deck of sorted) expect(actual.find((d) => d.name === deck.name)?.cards).toEqual(deck.cards)
    expect(counts.rows).toBe(5)
    expect(counts.skipped).toBe(2)
    expect(counts.deleted).toBe(1)
    expect(counts.empty).toBe(1)
    expect(counts.decks).toBe(2)
    expect(counts.cards).toBe(expected.reduce((n, deck) => n + deck.cards.length, 0))
  }
})

test('a quoted field cut across chunks keeps its quotes and newlines', async () => {
  const text = `${HEADER}\ng1\tBasic\tAnKing::Step 1::Deck\t"Line one\nLine ""two"""\t"Back, with comma"\t#AK_Step1\n`
  const cards: ParsedCard[] = []
  await parseAnkiStream(streamOf(text, 3), (_deck, batch) => {
    cards.push(...batch)
  })
  expect(cards).toEqual([{ term: 'Line one Line "two"', definition: 'Back, with comma' }])
})

test('deck paths become a chapter and a topic, skipping the shared AnKing and Step 1 folders', () => {
  expect(deckParts('AnKing::Step 1::Zanki Step Decks::Zanki Cardiovascular::Cardio Auscultation Sounds [Anonymous]')).toEqual({
    chapter: 'Zanki Cardiovascular',
    topic: 'Cardio Auscultation Sounds',
  })
  expect(deckParts('AnKing')).toEqual({ chapter: 'AnKing', topic: 'AnKing' })
})
