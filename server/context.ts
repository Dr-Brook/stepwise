import type { MiddlewareHandler } from 'hono'

import type { AppContext } from '../src/worker/env'
import { APP_ROOT, envFilesLoaded } from './env'
import type { SqlDb } from './mysql'
import { ensureMysqlSchema } from './schema'

const DB_VARS = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'] as const

/**
 * The cPanel-specific half of the 503. Names which variables are present, never
 * their values: "no database" and "a database with a variable typo in its name"
 * look identical from the browser otherwise, and the panel is easy to fill in
 * wrongly (`DB_HOST` under `DB_HOSTNAME`, a value saved without pressing Save).
 */
function databaseHint(): string {
  const looked = envFilesLoaded.length > 0 ? `Read ${envFilesLoaded.join(', ')}.` : `No .env file was found in ${APP_ROOT}.`
  const set = (name: string) => (process.env[name] ?? '').trim() !== ''
  let found: string
  if (set('DATABASE_URL')) {
    found = 'DATABASE_URL is set but could not be parsed as mysql://user:pass@host/database — percent-encode the password (a raw @, #, / or % breaks the URL), or remove DATABASE_URL and use DB_HOST/DB_NAME/DB_USER/DB_PASSWORD instead.'
  } else {
    const missing = DB_VARS.filter((name) => !set(name))
    found = missing.length === DB_VARS.length
      ? `None of ${DB_VARS.join(', ')} is set in the process environment.`
      : missing.length === 0
        ? 'All four DB_* variables are set.'
        : `Missing: ${missing.join(', ')}.`
  }
  return `${looked} ${found} Set them in cPanel -> Setup Node.js App -> Environment variables (one per row), save, then Restart the app, or create .env in ${APP_ROOT} with those lines.`
}

/**
 * Replaces the Worker's `requireDb`: checks the MySQL adapter is present,
 * applies the schema once, and puts it on the context where the shared routes
 * expect the D1 binding.
 */
export const requireDb: MiddlewareHandler<AppContext> = async (c, next) => {
  const binding = c.env.DB
  if (!binding) {
    return c.json(
      {
        error: 'database_missing',
        message: 'No database is configured. Set DATABASE_URL, or DB_HOST, DB_NAME, DB_USER and DB_PASSWORD, then restart the app.',
        hint: databaseHint(),
      },
      503,
    )
  }
  await ensureMysqlSchema((binding as unknown as SqlDb).pool)
  c.set('db', binding as unknown as D1Database)
  await next()
}

/**
 * Mutations must come from this app's own origin. `APP_ORIGIN` wins when it is
 * set (worth setting behind Passenger); otherwise the Host header that Apache
 * forwards is the reference, which still rejects any foreign site.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  const configured = process.env.APP_ORIGIN?.replace(/\/+$/, '')
  if (configured) return origin.replace(/\/+$/, '') === configured
  try {
    return new URL(origin).host === request.headers.get('host')
  } catch {
    return false
  }
}

export function isSecureRequest(request: Request): boolean {
  if ((process.env.APP_ORIGIN ?? '').startsWith('https://')) return true
  return request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https'
}
