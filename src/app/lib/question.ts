import type { Card } from '../../shared/types'
import { ASK, VIGNETTES, type Vignette } from '../content/vignettes'
import { isDue, isNew } from './queue'
import { shuffle } from './random'

// Builds Learn's one-best-answer questions.

const ROUND = 10
const OPTIONS = 4
/** Wrong options are drawn from this many of the closest cards, so they vary. */
const CLOSEST = 8

export type Option = {
  text: string
  /** What the option is, shown once the question has been answered. */
  label: string
  detail: string
}
export type Question = { card: Card; vignette: Vignette | null; prompt: string; ask: string; options: Option[]; answer: number }

const BY_CARD = new Map(VIGNETTES.map((v) => [v.card, v]))
const answerOf = (v: Vignette) => v.answer ?? v.card

// Starter cards that state the same fact from two angles. Offered against each
// other they would make a question with two right answers.
const SAME_FACT = [
  ['Natural killer cells', 'NK cell killing'],
  ['PPV and prevalence', 'Positive and negative predictive value'],
  ['Type I hypersensitivity', 'Testing for type I hypersensitivity', 'IgE'],
  ['Encapsulated bacteria and asplenia', 'Splenic dysfunction and encapsulated organisms'],
  ['Thiazide site and effect', 'Calcium oxalate stones'],
  ['Dementia versus delirium', 'Delirium'],
  ['Cirrhosis and portal hypertension', 'Portal hypertension collaterals'],
  ['Loop diuretic site and effect', 'Loop diuretic adverse effects'],
  ['Gastrin', 'Zollinger-Ellison syndrome'],
]

const isLabValue = (card: Card) => /^Normal /.test(card.term) && /\d/.test(card.definition)

const UNITS = /\s*(?:mOsmol\/kg H2O|mmol Hb\/L|% Hb\/cell|mg\/24 hr|million\/mm3|pg\/cell|mL\/min|mm\/hr|mm Hg|ng\/mL|μU\/mL|mg\/dL|g\/dL|mEq\/L|U\/L|kg\/m2|\/mm3|μm3|sec\b|% of RBCs|%)/g

/** A normal range without its units, which would otherwise give the answer away. */
export function bareRange(definition: string): string {
  return definition
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(UNITS, '')
    .replace(/^Recommended /, '')
    .trim()
}

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+-]{2,}/gu) ?? [])

/** Numbers and wording with the figures taken out: "Male 41–53" and "Male 36–46" have one shape. */
const shape = (text: string) => text.replace(/\d+(?:[.,]\d+)*/g, '0')

/** How alike two figures are in size, from 0 to 1. */
function sameSize(a: string, b: string): number {
  const first = (text: string) => Number((/\d+(?:[.,]\d+)*/.exec(text)?.[0] ?? '').replace(/,/g, ''))
  const [x, y] = [first(a), first(b)]
  if (!(x > 0) || !(y > 0)) return 0
  return 1 / (1 + Math.abs(Math.log10(x / y)))
}

/**
 * The cards most easily confused with this one: they share its rarer words, and
 * their answers look alike in length and form.
 */
function closest(card: Card, cards: Card[], text: (card: Card) => string): Card[] {
  const own = words(`${card.term} ${card.definition}`)
  const lab = isLabValue(card)
  const group = SAME_FACT.find((terms) => terms.includes(card.term))
  const seen = new Set([text(card)])
  const others = cards.filter((other) => {
    if (other.id === card.id || other.term === card.term || group?.includes(other.term)) return false
    if (seen.has(text(other))) return false
    seen.add(text(other))
    return true
  })

  const spread = new Map<string, number>()
  const wordsOf = new Map(others.map((other) => [other.id, words(`${other.term} ${other.definition}`)]))
  for (const set of wordsOf.values()) for (const word of set) if (own.has(word)) spread.set(word, (spread.get(word) ?? 0) + 1)

  const score = (other: Card) => {
    const [a, b] = [text(card), text(other)]
    if (lab) return (isLabValue(other) ? 1 : 0) + (shape(a) === shape(b) ? 2 : 0) + sameSize(a, b)
    let shared = 0
    for (const word of wordsOf.get(other.id)!) if (own.has(word)) shared += Math.log(1 + others.length / spread.get(word)!)
    const length = Math.min(a.length, b.length) / Math.max(a.length, b.length)
    return shared / Math.sqrt(wordsOf.get(other.id)!.size + 1) + length
  }
  return others
    .map((other) => ({ other, score: score(other) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.other)
}

function definitionQuestion(card: Card, cards: Card[]): Question {
  const lab = isLabValue(card)
  const text = (c: Card) => (lab && isLabValue(c) ? bareRange(c.definition) : c.definition)
  const wrong = shuffle(closest(card, cards, text).slice(0, CLOSEST)).slice(0, OPTIONS - 1)
  const options = shuffle([card, ...wrong]).map((c) => ({ text: text(c), label: c.term, detail: c.definition, id: c.id }))
  return {
    card,
    vignette: null,
    prompt: card.term,
    ask: lab ? 'Choose the normal range. Units are hidden until you answer.' : 'Choose the definition',
    options: options.map(({ id: _id, ...option }) => option),
    answer: options.findIndex((o) => o.id === card.id),
  }
}

function vignetteQuestion(card: Card, vignette: Vignette, cards: Card[]): Question {
  const answer = answerOf(vignette)
  const nearby = new Set(cards.map((c) => c.term))
  const stem = vignette.stem.toLowerCase()
  const pool = shuffle(VIGNETTES.filter((v) => v.ask === vignette.ask && answerOf(v) !== answer && !stem.includes(answerOf(v).toLowerCase())))
  // Conditions from the same deck first: they are the ones worth telling apart.
  const wrong = [...pool.filter((v) => nearby.has(v.card)), ...pool.filter((v) => !nearby.has(v.card))].slice(0, OPTIONS - 1)
  const options = shuffle([vignette, ...wrong])
  return {
    card,
    vignette,
    prompt: vignette.stem,
    ask: ASK[vignette.ask],
    options: options.map((v) => ({ text: answerOf(v), label: answerOf(v), detail: v === vignette ? '' : v.stem })),
    answer: options.indexOf(vignette),
  }
}

/**
 * A round of questions: reviews that are due first, then new cards, then the rest,
 * weakest first within each. `starter` decks use a clinical vignette wherever the
 * content has one for the card.
 */
export function buildQuestions(cards: Card[], starter: boolean): Question[] {
  const rank = (card: Card) => (isDue(card) ? 0 : isNew(card) ? 1 : 2)
  const chosen = shuffle(cards)
    .sort((a, b) => rank(a) - rank(b) || a.progress.mastery - b.progress.mastery)
    .slice(0, ROUND)
  return shuffle(chosen).map((card) => {
    const vignette = starter ? BY_CARD.get(card.term) : undefined
    return vignette ? vignetteQuestion(card, vignette, cards) : definitionQuestion(card, cards)
  })
}
