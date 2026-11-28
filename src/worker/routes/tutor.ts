import { Hono } from 'hono'

import { GUIDE } from '../../app/content/guide'
import type { TutorMessage, TutorReply } from '../../shared/types'
import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext, Env } from '../env'

// The tutor chats about the learner's own material: their decks and cards come
// from the database, the chapters from src/app/content/guide.ts. The model key
// lives in the server environment and never reaches the browser, and a daily
// per-account cap stops a public deployment from spending the owner's credits
// without limit.
export const tutor = new Hono<AppContext>()

const DAY_LIMIT = 60
const MAX_TURNS = 12
const MAX_CHARS = 2_000
const MAX_TOKENS = 700
const TIMEOUT_MS = 45_000
const DEFAULT_BASE_URL = 'https://api.fireworks.ai/inference/v1'

// Words that carry no retrieval signal: they match half the library.
const STOP = new Set([
  'about', 'after', 'again', 'against', 'also', 'answer', 'another', 'because', 'before', 'being', 'between',
  'could', 'does', 'doing', 'during', 'every', 'explain', 'from', 'have', 'having', 'into', 'just', 'know',
  'like', 'more', 'most', 'much', 'need', 'only', 'other', 'please', 'question', 'really', 'should', 'since',
  'some', 'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'think', 'this',
  'those', 'through', 'under', 'until', 'very', 'want', 'well', 'were', 'what', 'when', 'where', 'which',
  'while', 'will', 'with', 'would', 'your', 'quiz', 'cards', 'card', 'deck', 'decks',
])

const today = () => new Date().toISOString().slice(0, 10)

/** The key, model and endpoint, from the server environment only. */
function config(env: Env): { key?: string; model: string; baseUrl: string } {
  const key = (env.TUTOR_API_KEY ?? env.FIREWORKS_API_KEY ?? env.OPENAI_API_KEY ?? '').trim() || undefined
  const baseUrl = (env.TUTOR_BASE_URL ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, '')
  return { key, model: (env.TUTOR_MODEL ?? '').trim(), baseUrl }
}

export const tutorConfigured = (env: Env) => Boolean(config(env).key)

function keywords(text: string): string[] {
  const words = new Set<string>()
  for (const word of text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []) {
    if (!STOP.has(word)) words.add(word)
    if (words.size === 6) break
  }
  return [...words]
}

/** Only real turns from the client, capped so one request cannot be expensive. */
function clean(messages: unknown): TutorMessage[] {
  if (!Array.isArray(messages)) return []
  const out: TutorMessage[] = []
  for (const item of messages.slice(-MAX_TURNS)) {
    const role = (item as { role?: unknown } | null)?.role
    const content = (item as { content?: unknown } | null)?.content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue
    const text = content.trim().slice(0, MAX_CHARS)
    if (text) out.push({ role, content: text })
  }
  return out
}

type Usage = { count: number; exists: boolean }

async function messagesToday(db: D1Database, owner: string): Promise<Usage> {
  const row = await db.prepare(`SELECT messages FROM tutor_usage WHERE owner_sub = ? AND day = ?`).bind(owner, today()).first<{ messages: number }>()
  return { count: row ? Number(row.messages) : 0, exists: Boolean(row) }
}

/** One statement either way, so the same SQL runs on D1 and on MySQL. */
async function countMessage(db: D1Database, owner: string, usage: Usage): Promise<void> {
  const day = today()
  if (usage.exists) await db.prepare(`UPDATE tutor_usage SET messages = messages + 1 WHERE owner_sub = ? AND day = ?`).bind(owner, day).run()
  else await db.prepare(`INSERT INTO tutor_usage (owner_sub, day, messages) VALUES (?, ?, 1)`).bind(owner, day).run()
}

type Grounding = { decks: number; cards: number; text: string }

async function ground(db: D1Database, owner: string, question: string): Promise<Grounding> {
  const decks = await db
    .prepare(
      `SELECT d.title, d.section, d.chapter,
        (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS n,
        (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id
          WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND (p.next_due IS NULL OR p.next_due <= ?)) AS due
       FROM decks d WHERE d.owner_sub = ? ORDER BY d.updated_at DESC LIMIT 40`,
    )
    .bind(now(), owner)
    .all<{ title: string; section: string | null; chapter: string | null; n: number; due: number }>()

  const words = keywords(question)
  let cards: { term: string; definition: string; deck: string | null }[] = []
  if (words.length > 0) {
    // Retrieval is deliberately plain: the question's own words against the
    // learner's cards, which keeps it fast on a large imported deck.
    const like = words.map(() => 'LOWER(c.term) LIKE ? OR LOWER(c.definition) LIKE ?').join(' OR ')
    const rows = await db
      .prepare(`SELECT c.term, c.definition, d.title AS deck FROM cards c LEFT JOIN decks d ON d.id = c.deck_id WHERE c.owner_sub = ? AND (${like}) LIMIT 24`)
      .bind(owner, ...words.flatMap((word) => [`%${word}%`, `%${word}%`]))
      .all<{ term: string; definition: string; deck: string | null }>()
    cards = rows.results
  }

  const lines: string[] = []
  if (decks.results.length > 0) {
    lines.push('THE STUDENT\'S DECKS (title — cards, due now · book filing):')
    for (const deck of decks.results) {
      const filed = [deck.section, deck.chapter].filter(Boolean).join(' · ')
      lines.push(`- ${deck.title} — ${Number(deck.n)} cards, ${Number(deck.due)} due${filed ? ` · ${filed}` : ''}`)
    }
  }
  if (cards.length > 0) {
    lines.push('', 'CARDS THAT MATCH THE QUESTION (from the student\'s own library):')
    for (const card of cards) {
      lines.push(`[${card.deck ?? 'deck'}] Q: ${card.term}`, `A: ${card.definition}`)
    }
  }
  lines.push('', 'GUIDE CHAPTERS IN THE APP:')
  for (const chapter of GUIDE) lines.push(`- ${chapter.title} (/guide/${chapter.slug}): ${chapter.summary}`)
  return { decks: decks.results.length, cards: cards.length, text: lines.join('\n') }
}

function systemPrompt(grounding: Grounding): string {
  return [
    'You are the study tutor inside Stepwise, a USMLE Step 1 flashcard app.',
    '',
    'How to answer:',
    '- Start from the material below: the student\'s own cards, their deck inventory, and the app\'s guide chapters.',
    '- Be a coach, not an encyclopedia. A few short paragraphs, or a short list with dashes. No Markdown syntax, no tables, no headings.',
    '- Retrieval first: after a short explanation, ask one check question and wait for the answer before moving on.',
    '- Never invent numbers, ranges, percentages, thresholds, doses or timelines. If you are not sure of a figure, say so and explain the concept instead.',
    '- Keep qualifiers ("usually", "may", "approximately"). Say plainly when something is not in the student\'s cards or the guide.',
    '- Suggest what to study next only from the deck inventory above, preferring decks with cards due.',
    '- This is exam preparation only, not advice about a real patient.',
    '',
    grounding.text,
  ].join('\n')
}

type Completion = { ok: true; reply: string } | { ok: false; status: number; message: string; hint?: string }

async function complete(env: Env, system: string, messages: TutorMessage[]): Promise<Completion> {
  const { key, model, baseUrl } = config(env)
  if (!key) {
    return {
      ok: false,
      status: 503,
      message: 'The AI tutor is not configured.',
      hint: 'Set TUTOR_API_KEY (FIREWORKS_API_KEY or OPENAI_API_KEY also work) in the application environment and restart the app. Optionally set TUTOR_MODEL and TUTOR_BASE_URL.',
    }
  }
  if (!model) {
    return {
      ok: false,
      status: 503,
      message: 'The AI tutor has no model set.',
      hint: 'Set TUTOR_MODEL to a chat model id from your provider\'s catalog (Fireworks ids look like accounts/fireworks/models/<model>), then restart the app.',
    }
  }

  let response: Response
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, ...messages],
        temperature: 0.4,
        max_tokens: MAX_TOKENS,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    console.error('[stepwise] tutor request failed', error)
    return {
      ok: false,
      status: 502,
      message: 'The tutor could not reach the model provider.',
      hint: `Check TUTOR_BASE_URL (currently ${baseUrl}) and the server's outbound network access.`,
    }
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 240)
    console.error(`[stepwise] tutor provider ${response.status}: ${detail}`)
    const hint =
      response.status === 401 || response.status === 403
        ? 'The provider rejected the API key. Check TUTOR_API_KEY.'
        : response.status === 404
          ? `The provider has no model "${model}". Check TUTOR_MODEL and TUTOR_BASE_URL.`
          : detail || undefined
    return { ok: false, status: 502, message: `The model provider returned ${response.status}.`, hint }
  }

  const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null
  const content = data?.choices?.[0]?.message?.content
  const reply = typeof content === 'string' ? content.trim() : ''
  if (!reply) return { ok: false, status: 502, message: 'The model returned an empty answer.', hint: 'Try a different TUTOR_MODEL.' }
  return { ok: true, reply }
}

tutor.get('/status', async (c) => {
  const { key, model } = config(c.env)
  const usage = await messagesToday(c.get('db'), c.get('user').sub)
  return privateJson(c, { configured: Boolean(key), model: model || null, used: usage.count, limit: DAY_LIMIT })
})

tutor.post('/chat', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub

  const body = await c.req.json<{ messages?: unknown }>().catch(() => null)
  const messages = clean(body?.messages)
  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    return c.json({ error: 'Ask a question first.' }, 400)
  }

  const usage = await messagesToday(db, owner)
  if (usage.count >= DAY_LIMIT) {
    return c.json(
      {
        error: 'tutor_limit',
        message: `You have used all ${DAY_LIMIT} tutor messages for today.`,
        hint: 'The counter resets at midnight UTC. Flashcards and the guide are always unlimited.',
      },
      429,
    )
  }

  const question = messages.filter((m) => m.role === 'user').at(-1)?.content ?? ''
  const grounding = await ground(db, owner, question)
  const answer = await complete(c.env, systemPrompt(grounding), messages)
  if (!answer.ok) return c.json({ error: 'tutor_failed', message: answer.message, hint: answer.hint }, answer.status as 502)

  await countMessage(db, owner, usage)
  const reply: TutorReply = {
    reply: answer.reply,
    model: config(c.env).model,
    used: { day: today(), count: usage.count + 1, limit: DAY_LIMIT },
    grounding: { decks: grounding.decks, cards: grounding.cards },
  }
  return privateJson(c, reply)
})
