import { createHash, randomBytes, randomUUID } from 'node:crypto'

import type { FreebuffUser } from '@freebuff/auth'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Context, MiddlewareHandler } from 'hono'

import type { AppContext } from '../src/worker/env'
import { isSecureRequest, requireDb, sameOrigin } from './context'
import type { SqlDb } from './mysql'
import { hashPassword, verifyPassword } from './password'

// Sign in with Freebuff only trusts the Freebuff site origins, so the cPanel
// target issues its own sessions: a scrypt password hash in `auth_users` and a
// random token whose SHA-256 is stored in `auth_sessions`. The token is the
// cookie; `owner_sub` from it is what every shared route already scopes by.

export const COOKIE_NAME = 'sw_session'
const SESSION_TTL_MS = 30 * 86_400_000
const MIN_PASSWORD = 8
const MAX_PASSWORD = 200
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ATTEMPT_WINDOW_MS = 10 * 60_000
const MAX_ATTEMPTS = 10

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Simple in-process throttle; enough to stop a password-guessing loop. */
const attempts = new Map<string, { count: number; resetAt: number }>()

function throttled(key: string): boolean {
  const now = Date.now()
  const entry = attempts.get(key)
  if (!entry || entry.resetAt < now) {
    if (attempts.size > 5_000) attempts.clear()
    attempts.set(key, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS })
    return false
  }
  entry.count += 1
  return entry.count > MAX_ATTEMPTS
}

type Credentials = { email?: string; password?: string; name?: string }

async function readBody(c: Context<AppContext>): Promise<Credentials> {
  try {
    const body = (await c.req.json()) as unknown
    return body && typeof body === 'object' ? (body as Credentials) : {}
  } catch {
    return {}
  }
}

async function startSession(c: Context<AppContext>, db: SqlDb, owner: string): Promise<void> {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  await db
    .prepare(`INSERT INTO auth_sessions (token_hash, owner_sub, created_at, expires_at) VALUES (?, ?, ?, ?)`)
    .bind(hashToken(token), owner, now, now + SESSION_TTL_MS)
    .run()
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
    secure: isSecureRequest(c.req.raw),
  })
}

async function sessionUser(db: SqlDb, token: string): Promise<FreebuffUser | null> {
  const row = await db
    .prepare(
      `SELECT a.owner_sub, u.email, u.name FROM auth_sessions a JOIN auth_users u ON u.owner_sub = a.owner_sub WHERE a.token_hash = ? AND a.expires_at > ?`,
    )
    .bind(hashToken(token), Date.now())
    .first<{ owner_sub: string; email: string; name: string | null }>()
  if (!row) return null
  return { sub: row.owner_sub, email: row.email, name: row.name ?? undefined, email_verified: true }
}

export const requireUser: MiddlewareHandler<AppContext> = async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !sameOrigin(c.req.raw)) {
    return c.json({ error: 'Cross-origin request refused.' }, 403)
  }
  const db = c.env.DB as unknown as SqlDb | undefined
  const token = getCookie(c, COOKIE_NAME)
  const user = db && token ? await sessionUser(db, token) : null
  if (!user) return c.json({ error: 'Sign in required.' }, 401)
  c.set('user', user)
  await next()
}

export const auth = new Hono<AppContext>()

/** Public: the sign-in page asks which kind of auth this deployment uses. */
auth.get('/status', (c) => {
  c.header('Cache-Control', 'private, no-store')
  return c.json({ mode: 'session', database: Boolean(c.env.DB), files: Boolean(c.env.FILES) })
})

auth.post('/register', requireDb, async (c) => {
  if (!sameOrigin(c.req.raw)) return c.json({ error: 'Cross-origin request refused.' }, 403)
  const db = c.env.DB as unknown as SqlDb
  const input = await readBody(c)
  const email = (input.email ?? '').trim().toLowerCase().slice(0, 191)
  const password = input.password ?? ''
  const name = input.name?.trim().slice(0, 120) || null
  if (!EMAIL.test(email)) return c.json({ error: 'Enter a valid email address.' }, 400)
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return c.json({ error: `Use a password of at least ${MIN_PASSWORD} characters.` }, 400)
  }
  if (throttled(`register|${email}`)) return c.json({ error: 'Too many attempts. Try again in a few minutes.' }, 429)
  if (await db.prepare(`SELECT owner_sub FROM auth_users WHERE email = ?`).bind(email).first()) {
    return c.json({ error: 'That email already has an account.' }, 409)
  }
  const owner = `local-${randomUUID()}`
  const now = Date.now()
  // The `users` row is deliberately left to GET /api/me: that route seeds the
  // starter library for an owner it has not seen before, and pre-creating the
  // row here would skip it.
  await db
    .prepare(`INSERT INTO auth_users (owner_sub, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(owner, email, name, await hashPassword(password), now)
    .run()
  await startSession(c, db, owner)
  return c.json({ ok: true }, 201)
})

auth.post('/login', requireDb, async (c) => {
  if (!sameOrigin(c.req.raw)) return c.json({ error: 'Cross-origin request refused.' }, 403)
  const db = c.env.DB as unknown as SqlDb
  const input = await readBody(c)
  const email = (input.email ?? '').trim().toLowerCase().slice(0, 191)
  const password = input.password ?? ''
  if (throttled(`login|${email}`)) return c.json({ error: 'Too many attempts. Try again in a few minutes.' }, 429)
  const row = await db
    .prepare(`SELECT owner_sub, password_hash FROM auth_users WHERE email = ?`)
    .bind(email)
    .first<{ owner_sub: string; password_hash: string }>()
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return c.json({ error: 'That email and password do not match.' }, 401)
  }
  await startSession(c, db, row.owner_sub)
  return c.json({ ok: true })
})

auth.post('/logout', async (c) => {
  const token = getCookie(c, COOKIE_NAME)
  const db = c.env.DB as unknown as SqlDb | undefined
  if (token && db) await db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).bind(hashToken(token)).run()
  deleteCookie(c, COOKIE_NAME, { path: '/' })
  return c.json({ ok: true })
})
