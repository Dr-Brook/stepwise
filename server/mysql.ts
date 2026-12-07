import mysql from 'mysql2/promise'
import type { Pool, ResultSetHeader } from 'mysql2/promise'

import { toMysql } from './sql'

// The Worker routes talk to D1 through `prepare(sql).bind(...args)` and then
// `.all()`, `.first()` or `.run()`, plus `db.batch(...)` for groups of writes.
// This module implements exactly that surface on top of MySQL so the routes and
// the seed library run unmodified.

export type QueryResult<Row = Record<string, unknown>> = {
  results: Row[]
  success: true
  meta: { changes: number; last_row_id: number }
}

type Runner = (sql: string, params: unknown[]) => Promise<unknown>

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : []
}

function asHeader(value: unknown): ResultSetHeader | undefined {
  return value && typeof value === 'object' && 'affectedRows' in value ? (value as ResultSetHeader) : undefined
}

export class Statement {
  constructor(
    private readonly runner: Runner,
    readonly sql: string,
    readonly params: unknown[] = [],
  ) {}

  bind(...values: unknown[]): Statement {
    return new Statement(this.runner, this.sql, values)
  }

  async all<T = Record<string, unknown>>(): Promise<QueryResult<T>> {
    const rows = await this.runner(this.sql, this.params)
    return { results: asRows(rows) as T[], success: true, meta: { changes: 0, last_row_id: 0 } }
  }

  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const rows = await this.runner(this.sql, this.params)
    const row = asRows(rows)[0]
    if (!row) return null
    return (column ? row[column] : row) as T
  }

  async run(): Promise<QueryResult> {
    const header = asHeader(await this.runner(this.sql, this.params))
    return { results: [], success: true, meta: { changes: header?.affectedRows ?? 0, last_row_id: header?.insertId ?? 0 } }
  }
}

export type SqlDb = {
  pool: Pool
  prepare(sql: string): Statement
  batch(statements: Statement[]): Promise<QueryResult[]>
}

export function createDb(pool: Pool): SqlDb {
  const runner: Runner = async (sql, params) => {
    const [rows] = await pool.query(toMysql(sql), params as never[])
    return rows
  }
  return {
    pool,
    prepare: (sql) => new Statement(runner, sql),
    /** One transaction for the group, mirroring D1's batched write. */
    async batch(statements) {
      if (statements.length === 0) return []
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const run: Runner = async (sql, params) => {
          const [rows] = await connection.query(toMysql(sql), params as never[])
          return rows
        }
        const results: QueryResult[] = []
        for (const statement of statements) {
          const rows = await run(statement.sql, statement.params)
          results.push({
            results: asRows(rows),
            success: true,
            meta: { changes: asHeader(rows)?.affectedRows ?? 0, last_row_id: asHeader(rows)?.insertId ?? 0 },
          })
        }
        await connection.commit()
        return results
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
  }
}

/** cPanel prints the database credentials separately; a URL works too. */
export function poolFromEnv(env: NodeJS.ProcessEnv = process.env): Pool | null {
  const url = env.DATABASE_URL ?? env.MYSQL_URL
  if (url) {
    try {
      return mysql.createPool({ uri: url, connectionLimit: 8, dateStrings: true, charset: 'utf8mb4' } as mysql.PoolOptions)
    } catch (error) {
      // This used to throw while the module was still loading, which killed the
      // whole app: Passenger then answers 503 with an empty body and nothing on
      // the site says why. Keep the app up and let /api report the database.
      console.error(
        '[stepwise] DATABASE_URL could not be parsed, so the app is running without MySQL:',
        error instanceof Error ? error.message : String(error),
        '— percent-encode the password (a raw @, #, / or % breaks the URL), or set DB_HOST/DB_NAME/DB_USER/DB_PASSWORD instead.',
      )
      return null
    }
  }
  const host = env.DB_HOST ?? env.MYSQL_HOST
  if (!host) return null
  // Half a configuration is worse than none: a pool built from a typo'd panel
  // entry fails per query with an opaque error, so treat it as unconfigured and
  // let requireDb name the variables that are actually missing.
  const database = env.DB_NAME ?? env.MYSQL_DATABASE
  const user = env.DB_USER ?? env.MYSQL_USER
  if (!database || !user) return null
  try {
    return mysql.createPool({
      host,
      port: Number(env.DB_PORT ?? env.MYSQL_PORT ?? 3306),
      user,
      password: env.DB_PASSWORD ?? env.MYSQL_PASSWORD,
      database,
      connectionLimit: 8,
      // DATE() comes back as `YYYY-MM-DD` strings, which is what the stats and
      // streak queries compare against.
      dateStrings: true,
      charset: 'utf8mb4',
    })
  } catch (error) {
    console.error(
      '[stepwise] DB_HOST/DB_NAME/DB_USER could not build a MySQL pool, so the app is running without MySQL:',
      error instanceof Error ? error.message : String(error),
    )
    return null
  }
}
