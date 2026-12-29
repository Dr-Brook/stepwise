import { expect, test } from 'bun:test'

import { MIGRATIONS } from '../server/schema'
import { COLUMNS } from '../src/worker/db'

const pairs = (list: string[]) =>
  list
    .map((sql) => /ALTER TABLE (\w+) ADD COLUMN (\w+)/.exec(sql))
    .filter((match): match is RegExpExecArray => Boolean(match))
    .map((match) => `${match[1]}.${match[2]}`)

// D1 and MySQL each keep their own list of columns added after a deployment. If
// a column lands in one and not the other, a database that already existed keeps
// the old shape and the routes fail at runtime — which is exactly what happened
// when the starter-deck gate shipped.
test('every column added after a deployment is added on both targets', () => {
  // The book filing predates the MySQL target, whose tables always had it.
  const filing = ['decks.section', 'decks.chapter', 'decks.topic']
  const shared = pairs(COLUMNS).filter((pair) => !filing.includes(pair))
  expect(shared).toEqual([
    'decks.seed_key',
    'decks.seed_hash',
    'cards.seed_key',
    'decks.last_accessed_at',
    'users.exam_date',
    'users.new_per_day',
    'card_progress.first_seen',
  ])
  expect(pairs(MIGRATIONS)).toEqual(shared)
})
