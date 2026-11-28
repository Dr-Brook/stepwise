import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { diskBucket } from '../server/files'
import { hashPassword, verifyPassword } from '../server/password'
import { toMysql } from '../server/sql'

test('the shared routes’ SQLite idioms are translated for MySQL', () => {
  // The card_progress upsert in routes/decks.ts.
  const upsert = toMysql(
    `INSERT INTO card_progress (card_id, owner_sub) VALUES (?, ?)
     ON CONFLICT(card_id) DO UPDATE SET correct = excluded.correct, mastery = excluded.mastery`,
  )
  expect(upsert).toContain('ON DUPLICATE KEY UPDATE correct = VALUES(correct), mastery = VALUES(mastery)')
  expect(upsert).not.toContain('ON CONFLICT')

  // The day grouping in routes/account.ts.
  expect(toMysql(`SELECT date(created_at / 1000, 'unixepoch') AS day FROM sessions`)).toBe(
    `SELECT DATE(FROM_UNIXTIME(created_at / 1000)) AS day FROM sessions`,
  )
  expect(toMysql(`INSERT OR IGNORE INTO t (a) VALUES (?)`)).toBe(`INSERT IGNORE INTO t (a) VALUES (?)`)

  // Ordinary SQL is left exactly as written.
  const plain = `SELECT * FROM decks WHERE owner_sub = ? AND id = ? ORDER BY updated_at DESC LIMIT 10`
  expect(toMysql(plain)).toBe(plain)
})

test('passwords hash with scrypt and never round-trip in plain text', async () => {
  const stored = await hashPassword('correct horse battery staple')
  expect(stored).toStartWith('scrypt$')
  expect(stored).not.toContain('correct horse battery staple')
  expect(await verifyPassword('correct horse battery staple', stored)).toBe(true)
  expect(await verifyPassword('correct horse battery stapl', stored)).toBe(false)
  expect(await verifyPassword('anything', 'not-a-hash')).toBe(false)
  expect(await verifyPassword('anything', 'scrypt$$')).toBe(false)
})

test('the disk bucket stores objects with their content type and refuses escapes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stepwise-storage-'))
  try {
    const bucket = diskBucket(root)
    await bucket.put('owner/cards/card-1/pic', 'PNG-ish bytes', { httpMetadata: { contentType: 'image/png' } })
    const stored = await bucket.get('owner/cards/card-1/pic')
    expect(stored?.httpMetadata.contentType).toBe('image/png')
    expect(await new Response(stored?.body).text()).toBe('PNG-ish bytes')

    // Backups import images as raw bytes, not streams.
    await bucket.put('owner/cards/card-2/pic', new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: 'image/png' } })
    const raw = await bucket.get('owner/cards/card-2/pic')
    expect(new Uint8Array(await new Response(raw?.body).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
    expect(raw?.httpMetadata.contentType).toBe('image/png')

    expect(await bucket.get('owner/cards/missing')).toBeNull()
    await bucket.delete('owner/cards/card-1/pic')
    expect(await bucket.get('owner/cards/card-1/pic')).toBeNull()

    await expect(bucket.put('../escape', 'nope')).rejects.toThrow(/outside storage/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
