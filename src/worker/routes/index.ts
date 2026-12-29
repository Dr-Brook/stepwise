import type { Hono } from 'hono'

import type { AppContext } from '../env'
import { account } from './account'
import { decks } from './decks'
import { study } from './study'
import { transfer } from './transfer'
import { tutor } from './tutor'

/** Every signed-in route. Both servers mount this one list, so neither can miss one. */
export function mountRoutes(api: Hono<AppContext>) {
  api.route('/', account)
  api.route('/decks', decks)
  api.route('/study', study)
  api.route('/transfer', transfer)
  api.route('/tutor', tutor)
}
