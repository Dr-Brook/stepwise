import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'

import type { AppContext, Env } from '../src/worker/env'
import { account } from '../src/worker/routes/account'
import { decks } from '../src/worker/routes/decks'
import { transfer } from '../src/worker/routes/transfer'
import { tutor } from '../src/worker/routes/tutor'
import { auth, requireUser } from './auth'
import { requireDb } from './context'
import { APP_ROOT, loadEnvFiles } from './env'
import { diskBucket } from './files'
import { createDb, poolFromEnv } from './mysql'
import { ensureMysqlSchema } from './schema'

// The cPanel target: the same Hono routes the Worker runs, on Node, with MySQL
// instead of D1, a storage directory instead of R2, and its own sessions
// instead of Sign in with Freebuff.

// Real environment variables (cPanel's Setup Node.js App panel) win over the
// file, so a leftover .env can never mask what the host was configured with.
const loadedEnv = loadEnvFiles()
if (loadedEnv.length > 0) console.log(`[stepwise] env from ${loadedEnv.join(', ')}`)

const port = Number(process.env.PORT) || 3000
const hostname = process.env.HOST || undefined
// Both paths are anchored to the application root, not the cwd Passenger
// happens to start in.
const clientDir = resolve(APP_ROOT, process.env.CLIENT_DIR ?? 'dist/client')
const storageDir = resolve(APP_ROOT, process.env.STORAGE_DIR ?? 'storage')

const pool = poolFromEnv()
const db = pool ? createDb(pool) : null
const bucket = diskBucket(storageDir)

const env = {
  DB: (db ?? undefined) as unknown as Env['DB'],
  FILES: bucket as unknown as Env['FILES'],
  AUTH_MODE: 'session',
  // The tutor's provider settings come from the panel or .env, never the client.
  TUTOR_API_KEY: (process.env.TUTOR_API_KEY ?? '').trim() || undefined,
  TUTOR_BASE_URL: process.env.TUTOR_BASE_URL,
  TUTOR_MODEL: process.env.TUTOR_MODEL,
  FIREWORKS_API_KEY: (process.env.FIREWORKS_API_KEY ?? '').trim() || undefined,
  OPENAI_API_KEY: (process.env.OPENAI_API_KEY ?? '').trim() || undefined,
  ASSETS: { fetch: async () => new Response(null, { status: 404 }) } as unknown as Env['ASSETS'],
} satisfies Env

const app = new Hono<AppContext>()

// `db` separates "nothing was set" from "something was set and could not be
// used" (a malformed DATABASE_URL, a half-filled DB_* set): the second is a
// settings bug, and /api/me names the setting. Anything else hides it behind
// the same word and sends the reader to the wrong place.
const anyDbSetting = () =>
  ['DATABASE_URL', 'MYSQL_URL', 'DB_HOST', 'MYSQL_HOST'].some((name) => (process.env[name] ?? '').trim() !== '')

app.get('/api/health', (c) => c.json({ ok: true, db: pool ? 'mysql' : anyDbSetting() ? 'unusable' : 'missing' }))
app.route('/api/auth', auth)

const api = new Hono<AppContext>()
api.use('*', requireDb, requireUser)
api.route('/', account)
api.route('/decks', decks)
api.route('/transfer', transfer)
api.route('/tutor', tutor)
app.route('/api', api)

if (!env.TUTOR_API_KEY && !env.FIREWORKS_API_KEY && !env.OPENAI_API_KEY) {
  console.log('[stepwise] no tutor API key set; the Tutor page will explain what to add')
}

// The cPanel application root doubles as the web root, so these paths must not
// fall through to the SPA fallback below or, worse, be served off disk by the
// web server. The .htaccess rules are the first line; this is the one that works
// whatever the rewrite engine decides to honour.
app.use('*', async (c, next) => {
  const path = c.req.path
  if (path === '/dist' || path.startsWith('/dist/') || path === '/node_modules' || path.startsWith('/node_modules/')) {
    return c.text('Not found.', 404)
  }
  await next()
})

// The client bundle sits beside the server on disk instead of behind the
// Worker's ASSETS binding.
app.use('*', serveStatic({ root: clientDir }))

app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Not found.' }, 404)
  try {
    // SPA fallback: React Router owns every other path.
    return c.html(await readFile(join(clientDir, 'index.html'), 'utf8'))
  } catch {
    return c.text('The client build is missing. Run `bun run build` before starting the server.', 500)
  }
})

app.onError((error, c) => {
  console.error('[stepwise]', error)
  // MySQL failures are the usual cPanel problem and each one has a distinct
  // code: ER_ACCESS_DENIED_ERROR (wrong password), ER_BAD_DB_ERROR (wrong
  // DB_NAME), ECONNREFUSED (wrong host or socket), and the user not being
  // attached to the database (ER_DBACCESS_DENIED_ERROR). Reporting the code,
  // and never the credentials, turns an opaque 500 into a fixable message.
  const code = (error as { code?: unknown }).code
  if (typeof code === 'string' && (code.startsWith('ER_') || code.startsWith('ECONN') || code === 'ETIMEDOUT')) {
    return c.json(
      {
        error: 'database_unreachable',
        message: `MySQL refused the connection (${code}).`,
        hint: `Check DB_NAME, DB_USER and DB_PASSWORD in cPanel -> Setup Node.js App -> Environment variables, or in ${APP_ROOT}/.env, then Restart the app. ${code === 'ER_ACCESS_DENIED_ERROR' ? 'The password is wrong, or the user was never attached to this database.' : code === 'ER_BAD_DB_ERROR' ? 'That database does not exist under that exact name.' : 'The server name is wrong, or MySQL is not accepting connections.'}`,
      },
      503,
    )
  }
  return c.json({ error: 'Something went wrong.' }, 500)
})

if (pool) {
  ensureMysqlSchema(pool)
    .then(() => console.log('[stepwise] mysql schema ready'))
    .catch((error: unknown) => console.error('[stepwise] mysql schema failed:', error instanceof Error ? error.message : error))
} else {
  console.warn(
    `[stepwise] no MySQL configuration: set DB_HOST/DB_NAME/DB_USER/DB_PASSWORD or DATABASE_URL in cPanel -> Setup Node.js App (application root ${APP_ROOT}), then Restart. /api routes answer 503 until then.`,
  )
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    const done = () => process.exit(0)
    setTimeout(done, 3_000).unref()
    void (pool ? pool.end().finally(done) : Promise.resolve(done()))
  })
}

serve(
  {
    fetch: (request) => app.fetch(request, env),
    port,
    hostname,
  },
  (info) => {
    console.log(`[stepwise] node server listening on http://${hostname ?? 'localhost'}:${info.port}`)
    console.log(`[stepwise] mysql ${pool ? 'configured' : 'MISSING'} · storage ${storageDir} · client ${clientDir}`)
  },
)
