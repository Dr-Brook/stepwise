import type { MiddlewareHandler } from 'hono'

import type { AppContext } from '../src/worker/env'
import type { SqlDb } from './mysql'
import { ensureMysqlSchema } from './schema'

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
