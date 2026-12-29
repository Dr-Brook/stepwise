import type { Pool } from 'mysql2/promise'

// MySQL's dialect of the schema in src/worker/db.ts. Differences that matter:
// epoch-millisecond timestamps are BIGINT, keys are VARCHAR because MySQL cannot
// index TEXT without a prefix length, the book filing columns are present from
// the start (the Worker adds them with ALTER TABLE), and indexes are declared
// inline because MySQL has no `CREATE INDEX IF NOT EXISTS`.
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    owner_sub VARCHAR(191) NOT NULL PRIMARY KEY,
    seeded_at BIGINT NULL,
    exam_date VARCHAR(10) NULL,
    new_per_day INT NULL,
    created_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS decks (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    title VARCHAR(120) NOT NULL,
    description TEXT NULL,
    seed_key VARCHAR(120) NULL,
    seed_hash VARCHAR(32) NULL,
    section VARCHAR(120) NULL,
    chapter VARCHAR(120) NULL,
    topic VARCHAR(120) NULL,
    hue INT NOT NULL DEFAULT 250,
    last_studied_at BIGINT NULL,
    last_accessed_at BIGINT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    KEY decks_owner (owner_sub, updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS cards (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    deck_id VARCHAR(64) NOT NULL,
    term TEXT NOT NULL,
    definition TEXT NOT NULL,
    image_key VARCHAR(255) NULL,
    seed_key VARCHAR(300) NULL,
    position INT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    KEY cards_deck (owner_sub, deck_id, position)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS card_progress (
    card_id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    deck_id VARCHAR(64) NOT NULL,
    correct INT NOT NULL DEFAULT 0,
    incorrect INT NOT NULL DEFAULT 0,
    streak INT NOT NULL DEFAULT 0,
    mastery INT NOT NULL DEFAULT 0,
    next_due BIGINT NULL,
    last_seen BIGINT NULL,
    first_seen BIGINT NULL,
    KEY progress_deck (owner_sub, deck_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    deck_id VARCHAR(64) NOT NULL,
    mode VARCHAR(16) NOT NULL,
    score INT NOT NULL,
    total INT NOT NULL,
    duration_ms INT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    KEY sessions_owner (owner_sub, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // Session auth replaces Sign in with Freebuff on this target. `owner_sub` on
  // every other table is the id minted here, so the routes stay unchanged.
  `CREATE TABLE IF NOT EXISTS auth_users (
    owner_sub VARCHAR(191) NOT NULL PRIMARY KEY,
    email VARCHAR(191) NOT NULL UNIQUE,
    name VARCHAR(120) NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at BIGINT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // The tutor's daily cap: one row per account per UTC day.
  `CREATE TABLE IF NOT EXISTS tutor_usage (
    owner_sub VARCHAR(191) NOT NULL,
    day CHAR(10) NOT NULL,
    messages INT NOT NULL DEFAULT 0,
    PRIMARY KEY (owner_sub, day)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash CHAR(64) NOT NULL PRIMARY KEY,
    owner_sub VARCHAR(191) NOT NULL,
    created_at BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    KEY auth_sessions_owner (owner_sub)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
]

// Additive migrations for a database that already exists. `CREATE TABLE IF NOT
// EXISTS` does nothing to a live table, so a column added after a deployment
// only appears through these. This list must stay in step with COLUMNS in
// src/worker/db.ts, which is the same job for D1.
export const MIGRATIONS = [
  `ALTER TABLE decks ADD COLUMN seed_key VARCHAR(120) NULL`,
  `ALTER TABLE decks ADD COLUMN seed_hash VARCHAR(32) NULL`,
  `ALTER TABLE cards ADD COLUMN seed_key VARCHAR(300) NULL`,
  `ALTER TABLE decks ADD COLUMN last_accessed_at BIGINT NULL`,
  `ALTER TABLE users ADD COLUMN exam_date VARCHAR(10) NULL`,
  `ALTER TABLE users ADD COLUMN new_per_day INT NULL`,
  `ALTER TABLE card_progress ADD COLUMN first_seen BIGINT NULL`,
]

const DUPLICATE_COLUMN = 1060

const ready = new WeakMap<Pool, Promise<void>>()

/** Runs the DDL once per pool; every statement is idempotent. */
export function ensureMysqlSchema(pool: Pool): Promise<void> {
  let pending = ready.get(pool)
  if (!pending) {
    pending = (async () => {
      for (const sql of SCHEMA) await pool.query(sql)
      for (const sql of MIGRATIONS) {
        try {
          await pool.query(sql)
        } catch (error) {
          // 1060 is "duplicate column": this database already has it.
          if ((error as { errno?: number }).errno !== DUPLICATE_COLUMN) throw error
        }
      }
    })().catch((error) => {
      ready.delete(pool)
      throw error
    })
    ready.set(pool, pending)
  }
  return pending
}
