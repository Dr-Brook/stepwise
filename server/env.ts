import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Passenger starts the process from somewhere that is not guaranteed to be the
// application root, and `.env` is deliberately not in git, so a git deploy can
// never carry credentials. Resolving from this module instead of the cwd makes
// `dist/server/app.mjs` the anchor: two levels up is the cPanel app root.
export const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Files that were actually read, so the 503 can say where it looked. */
export const envFilesLoaded: string[] = []

/**
 * Minimal `.env` reader: `KEY=value`, `#` comments, optional surrounding quotes.
 * Variables already present in the real environment win, because cPanel's
 * Setup Node.js App panel is the intended place to set them and it should never
 * be silently overridden by a stale file.
 */
export function loadEnvFiles(candidates: string[] = [resolve(APP_ROOT, '.env'), resolve(process.cwd(), '.env')]): string[] {
  for (const file of candidates) {
    if (!existsSync(file) || envFilesLoaded.includes(file)) continue
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim()
      if (line.length === 0 || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq < 1) continue
      const key = line.slice(0, eq).trim()
      let value = line.slice(eq + 1).trim()
      if (value.length > 1 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined || process.env[key] === '') process.env[key] = value
    }
    envFilesLoaded.push(file)
  }
  return envFilesLoaded
}
