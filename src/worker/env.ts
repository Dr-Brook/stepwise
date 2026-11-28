import type { FreebuffUser } from '@freebuff/auth'

export interface Env {
  ASSETS: Fetcher
  // Attached by Freebuff Sites once provisioned (sites_add_storage). Optional so
  // the app can explain what is missing instead of crashing.
  DB?: D1Database
  FILES?: R2Bucket
  // Injected on deploy once Sign in with Freebuff is enabled (sites_enable_auth).
  FREEBUFF_CLIENT_ID?: string
  FREEBUFF_ISSUER?: string
  APP_ORIGIN?: string
  // Set by the cPanel Node target, which signs users in with its own sessions
  // instead of Sign in with Freebuff.
  AUTH_MODE?: 'session'
  // The AI tutor calls an OpenAI-compatible endpoint from the server, so the key
  // is never in the browser bundle. Every field is optional: without a key the
  // Tutor page explains what to set instead of failing silently.
  TUTOR_API_KEY?: string
  TUTOR_BASE_URL?: string
  TUTOR_MODEL?: string
  FIREWORKS_API_KEY?: string
  OPENAI_API_KEY?: string
}

export type Variables = {
  user: FreebuffUser
  db: D1Database
}

export type AppContext = { Bindings: Env; Variables: Variables }
