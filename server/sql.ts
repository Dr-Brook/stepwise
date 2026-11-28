// The Hono routes in src/worker are shared by both runtimes: Cloudflare's D1
// (SQLite) and the cPanel Node target (MySQL). Rather than keeping a second,
// MySQL-only copy of every query, the handful of SQLite-isms the routes use are
// translated here on the way to the driver.

/** `date(created_at / 1000, 'unixepoch')` → `DATE(FROM_UNIXTIME(created_at / 1000))` */
const UNIX_EPOCH_DATE = /date\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\/\s*1000\s*,\s*'unixepoch'\s*\)/gi

/** `ON CONFLICT(col) DO UPDATE SET a = excluded.a, ...` → `ON DUPLICATE KEY UPDATE a = VALUES(a), ...` */
const CONFLICT = /ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+UPDATE\s+SET\s+([\s\S]+)$/i

export function toMysql(sql: string): string {
  let out = sql.replace(UNIX_EPOCH_DATE, 'DATE(FROM_UNIXTIME($1 / 1000))')
  out = out.replace(/INSERT\s+OR\s+IGNORE/gi, 'INSERT IGNORE')
  return out.replace(CONFLICT, (_match, assignments: string) =>
    `ON DUPLICATE KEY UPDATE ${assignments.replace(
      /\b([A-Za-z_][A-Za-z0-9_]*)\s*=\s*excluded\.([A-Za-z_][A-Za-z0-9_]*)/g,
      (_assignment, column: string, source: string) => `${column} = VALUES(${source})`,
    )}`,
  )
}
