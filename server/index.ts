import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'

import type { AppContext, Env } from '../src/worker/env'
import { account } from '../src/worker/routes/account'
import { decks } from '../src/worker/routes/decks'
import { transfer } from '../src/worker/routes/transfer'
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
  ASSETS: { fetch: async () => new Response(null, { status: 404 }) } as unknown as Env['ASSETS'],
} satisfies Env

const app = new Hono<AppContext>()

app.get('/api/health', (c) => c.json({ ok: true }))
app.route('/api/auth', auth)

const api = new Hono<AppContext>()
api.use('*', requireDb, requireUser)
api.route('/', account)
api.route('/decks', decks)
api.route('/transfer', transfer)
app.route('/api', api)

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
