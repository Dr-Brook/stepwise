// Parser for Anki text exports (the .txt an "Export > Notes in Plain Text"
// produces). AnKing and most community decks ship this format: a #header block
// describing the columns, then tab-separated rows whose fields may be quoted and
// may contain HTML, cloze markers, image and sound references.
//
// Cards are reduced to this app's one-prompt/one-answer shape: HTML, media
// references and vendor links are stripped, and each cloze deletion becomes its
// own card the way Anki would generate them.
//
// Exports can be very large (AnKing runs to hundreds of megabytes), so there are
// two entry points: `parseAnkiExport` for text already in memory, and
// `parseAnkiStream` for a file read in chunks, which never holds the whole
// export or all of its cards at once.
//
// Rows that produce no card are reported with a reason instead of one lumped
// count: a note tagged !DELETE was retired by the deck's maintainers, while a
// blank one has no wording left once HTML, images and sounds are stripped
// (image occlusion and diagram cards, mostly).

export type ParsedCard = { term: string; definition: string }
export type ParsedDeck = { name: string; cards: ParsedCard[] }
export type SkipReason = 'deleted' | 'empty'
export type SkipSample = { reason: SkipReason; deck: string; front: string; back: string }
export type ParseResult = {
  decks: ParsedDeck[]
  skipped: number
  total: number
  deleted: number
  empty: number
  duplicates: number
  samples: SkipSample[]
}
export type StreamResult = {
  rows: number
  skipped: number
  cards: number
  decks: number
  deleted: number
  empty: number
  samples: SkipSample[]
}

type Options = { separator: string; html: boolean; deckColumn: number; frontColumn: number; backColumn: number; tagsColumn: number | null }

const SAMPLE_LIMIT = 3

function readHeader(text: string): Options {
  const options: Options = { separator: '\t', html: false, deckColumn: 3, frontColumn: 4, backColumn: 5, tagsColumn: null }
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('#')) break
    const [rawKey, ...rest] = line.slice(1).split(':')
    const value = rest.join(':').trim()
    const key = rawKey.trim().toLowerCase()
    if (key === 'separator') options.separator = value.toLowerCase() === 'comma' ? ',' : '\t'
    if (key === 'html') options.html = value.toLowerCase() === 'true'
    if (key === 'deck column') options.deckColumn = Number(value) || 3
    if (key === 'notetype column') options.frontColumn = 4
    if (key === 'tags column') options.tagsColumn = Number(value) || null
  }
  return options
}

/**
 * Splits delimited text into records, honouring quoted fields. `push` accepts
 * arbitrary chunks, so a quoted field — even a quoted double quote — may be cut
 * anywhere and still parse the same as it would from one string.
 */
class RecordReader {
  private field = ''
  private record: string[] = []
  private quoted = false
  private pendingQuote = false

  constructor(private separator: string) {}

  push(chunk: string): string[][] {
    const records: string[][] = []
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i]
      if (this.pendingQuote) {
        this.pendingQuote = false
        if (ch === '"') {
          // "" inside a quoted field is one literal quote.
          this.field += '"'
          continue
        }
        this.quoted = false
      }
      if (this.quoted) {
        if (ch !== '"') {
          this.field += ch
          continue
        }
        if (i + 1 < chunk.length) {
          if (chunk[i + 1] === '"') {
            this.field += '"'
            i++
          } else this.quoted = false
        } else {
          // The next chunk decides whether this closes the field.
          this.pendingQuote = true
        }
        continue
      }
      if (ch === '"' && this.field === '') {
        this.quoted = true
        continue
      }
      if (ch === this.separator) {
        this.record.push(this.field)
        this.field = ''
        continue
      }
      if (ch === '\n') {
        this.record.push(this.field)
        records.push(this.record)
        this.record = []
        this.field = ''
        continue
      }
      if (ch === '\r') continue
      this.field += ch
    }
    return records
  }

  end(): string[][] {
    this.pendingQuote = false
    this.quoted = false
    if (this.field !== '' || this.record.length) {
      const last = [...this.record, this.field]
      this.record = []
      this.field = ''
      return [last]
    }
    return []
  }
}

function splitRecords(text: string, separator: string): string[][] {
  const reader = new RecordReader(separator)
  return [...reader.push(text), ...reader.end()]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

function decodeEntities(text: string): string {
  return text.replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name.toLowerCase()] ?? match)
}

/** HTML to readable text: keeps the words, drops the markup and media. */
export function stripHtml(input: string): string {
  let text = input
  text = text.replace(/<img\b[^>]*>/gi, ' ')
  text = text.replace(/\[sound:[^\]]*\]/gi, ' ')
  text = text.replace(/<br\s*\/?>/gi, ' ')
  text = text.replace(/<\/(div|p|li|tr|h[1-6])>/gi, ' ')
  text = text.replace(/<[^>]+>/g, '')
  text = decodeEntities(text)
  text = text.replace(/\s+/g, ' ').trim()
  return text
}

const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g

function clozeAnswers(text: string): { index: number; answer: string }[] {
  const found: { index: number; answer: string }[] = []
  for (const match of text.matchAll(CLOZE)) found.push({ index: Number(match[1]), answer: stripHtml(match[2]) })
  return found
}

/** The prompt for one cloze: that deletion blanked, the other deletions shown. */
function clozePrompt(text: string, index: number): string {
  const blanked = text.replace(CLOZE, (_match: string, n: string, body: string) => (Number(n) === index ? '____' : stripHtml(body)))
  return stripHtml(blanked)
}

export type RecordResult = { deck: string; cards: ParsedCard[] } | { skipped: SkipReason; sample: SkipSample | null }

/** One note, already split into its deck and fields, turned into cards. */
export function readNote(note: { deck: string; front: string; back: string; tags: string }): RecordResult {
  const sampleFor = (reason: SkipReason): SkipSample => ({
    reason,
    deck: note.deck,
    front: stripHtml(note.front).slice(0, 120),
    back: stripHtml(note.back).slice(0, 120),
  })
  // AnKing marks cards its maintainers have retired with this tag.
  if (note.tags.includes('!DELETE')) return { skipped: 'deleted', sample: sampleFor('deleted') }
  const cards = cardsFromFields(note.front, note.back)
  return cards.length > 0 ? { deck: note.deck, cards } : { skipped: 'empty', sample: sampleFor('empty') }
}

/** One note's front and back turned into this app's cards. */
export function cardsFromFields(front: string, back: string): ParsedCard[] {
  const cards: ParsedCard[] = []
  const answers = clozeAnswers(front)
  if (answers.length > 0) {
    for (const index of [...new Set(answers.map((a) => a.index))]) {
      const term = clozePrompt(front, index)
      const answer = answers.filter((a) => a.index === index).map((a) => a.answer).join(', ')
      const definition = stripHtml(back) ? `${answer} — ${stripHtml(back)}` : answer
      if (term && definition) cards.push({ term, definition })
    }
  } else {
    const term = stripHtml(front)
    const definition = stripHtml(back)
    if (term && definition) cards.push({ term, definition })
  }
  return cards
}

/** The file name of a note's first picture, which a .apkg carries alongside it. */
export function firstImage(...fields: string[]): string | null {
  for (const field of fields) {
    const match = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(field)
    if (match) return match[1]
  }
  return null
}

/** One note's row turned into this app's cards, or the reason it produces none. */
function readRecord(row: string[], options: Options): RecordResult {
  if (row.every((cell) => cell.trim() === '')) return { skipped: 'empty', sample: null }
  const deckName = (row[options.deckColumn - 1] ?? '').trim() || 'Imported'
  const front = row[options.frontColumn - 1] ?? ''
  const back = row[options.backColumn - 1] ?? ''
  const tags = options.tagsColumn ? (row[options.tagsColumn - 1] ?? '') : ''
  return readNote({ deck: deckName, front, back, tags })
}

export function parseAnkiExport(input: string): ParseResult {
  const options = readHeader(input)
  const body = input.replace(/^(#[^\n]*\n)+/, '')
  const rows = splitRecords(body, options.separator)
  const decks = new Map<string, ParsedCard[]>()
  const seen = new Set<string>()
  const samples: SkipSample[] = []
  let skipped = 0
  let total = 0
  let deleted = 0
  let empty = 0
  let duplicates = 0

  const keepSample = (sample: SkipSample | null) => {
    if (sample && samples.length < SAMPLE_LIMIT) samples.push(sample)
  }

  for (const row of rows) {
    const parsed = readRecord(row, options)
    if ('skipped' in parsed) {
      skipped++
      if (parsed.skipped === 'deleted') deleted++
      else empty++
      keepSample(parsed.sample)
      continue
    }
    total++
    const cards = decks.get(parsed.deck) ?? []
    let added = 0
    for (const card of parsed.cards) {
      const key = `${parsed.deck}::${card.term}`
      if (seen.has(key)) continue
      seen.add(key)
      cards.push(card)
      added++
    }
    if (added === 0) {
      skipped++
      duplicates++
    }
    decks.set(parsed.deck, cards)
  }

  return {
    decks: [...decks.entries()]
      .map(([name, cards]) => ({ name, cards }))
      .filter((deck) => deck.cards.length > 0)
      .sort((a, b) => b.cards.length - a.cards.length),
    skipped,
    total,
    deleted,
    empty,
    duplicates,
    samples,
  }
}

/**
 * Parses an export without ever holding all of it: the stream is decoded chunk
 * by chunk, records are parsed as they complete, and each one is handed to
 * `onRecord`, which is awaited so a slow consumer applies back-pressure instead
 * of letting cards pile up in memory.
 */
export async function parseAnkiStream(
  stream: ReadableStream<Uint8Array>,
  onRecord: (deck: string, cards: ParsedCard[]) => void | Promise<void>,
): Promise<StreamResult> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const deckNames = new Set<string>()
  const samples: SkipSample[] = []
  const counts: StreamResult = { rows: 0, skipped: 0, cards: 0, decks: 0, deleted: 0, empty: 0, samples }
  let options: Options | null = null
  let records: RecordReader | null = null
  let head = ''

  const consume = async (rows: string[][]) => {
    for (const row of rows) {
      if (!options) continue
      const parsed = readRecord(row, options)
      counts.rows++
      if ('skipped' in parsed) {
        counts.skipped++
        if (parsed.skipped === 'deleted') counts.deleted++
        else counts.empty++
        if (parsed.sample && samples.length < SAMPLE_LIMIT) samples.push(parsed.sample)
        continue
      }
      counts.cards += parsed.cards.length
      if (!deckNames.has(parsed.deck)) {
        deckNames.add(parsed.deck)
        counts.decks = deckNames.size
      }
      await onRecord(parsed.deck, parsed.cards)
    }
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      let text = decoder.decode(value, { stream: true })
      if (!options) {
        head += text
        let start = 0
        let decided = false
        for (;;) {
          const newline = head.indexOf('\n', start)
          if (newline === -1) break
          if (head.slice(start, newline).startsWith('#')) {
            start = newline + 1
            continue
          }
          options = readHeader(head.slice(0, start))
          records = new RecordReader(options.separator)
          text = head.slice(start)
          head = ''
          decided = true
          break
        }
        if (!decided) continue
      }
      await consume(records!.push(text))
    }
    const tail = decoder.decode()
    if (tail) {
      if (options) await consume(records!.push(tail))
    }
    if (options) await consume(records!.end())
  } finally {
    reader.releaseLock()
  }
  return counts
}

/** Anki deck paths look like "AnKing::Step 1::Zanki Step Decks::Zanki Cardiovascular::..." */
export function deckParts(name: string): { chapter: string; topic: string } {
  const parts = name
    .split('::')
    .map((part) => part.replace(/\[[^\]]*\]/g, '').replace(/_/g, ' ').trim())
    .filter(Boolean)
  if (parts.length === 0) return { chapter: 'AnKing', topic: 'Imported' }
  const topic = parts[parts.length - 1]
  // "AnKing" and "Step 1" are shared by every deck, so they make poor groups.
  const generic = /^(anking|step \d)$/i
  const ancestor = parts.slice(0, -1).reverse().find((part) => !generic.test(part))
  return { chapter: ancestor ?? 'AnKing', topic }
}
