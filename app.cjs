// Phusion Passenger (cPanel's "Setup Node.js App") starts a CommonJS file and
// cannot load ES modules directly, so this thin wrapper is the startup file: it
// hands over to the ESM server bundle built by `bun run build:all`.
//
// It also refuses to start on an interpreter this app cannot run on. Without
// this, an old Node (cPanel often defaults to 14) dies inside V8 with
// "Failed to reserve memory for new V8 Isolate", which reads like a hosting
// memory problem rather than a version problem.
const { existsSync } = require('node:fs')
const path = require('node:path')

const MIN_MAJOR = 22
const major = Number(String(process.versions.node).split('.')[0])

if (!(major >= MIN_MAJOR)) {
  console.error(
    `[stepwise] Node ${process.versions.node} is too old: this app needs Node ${MIN_MAJOR} or newer. ` +
      'It uses ESM imports, the global Fetch API and node: builtins that older releases do not have.',
  )
  console.error(
    '[stepwise] Fix: cPanel -> Setup Node.js App -> change this application to Node 22 (or 24), then Restart. ' +
      'If that version is not in the list, the host has not enabled it and the app cannot run here.',
  )
  process.exit(1)
}

const bundle = path.join(__dirname, 'dist', 'server', 'app.mjs')

console.log(`[stepwise] startup: node ${process.versions.node}, app root ${__dirname}, env ${process.env.NODE_ENV || 'unset'}`)

if (!existsSync(bundle)) {
  console.error(`[stepwise] missing ${bundle} — the app files were not uploaded into the application root, or the bundle was not built.`)
  process.exit(1)
}

if (!existsSync(path.join(__dirname, 'node_modules', 'hono'))) {
  console.error('[stepwise] node_modules/hono is missing — upload the packaged node_modules, or run "npm install --omit=dev" in this folder.')
}

import('./dist/server/app.mjs').catch((error) => {
  console.error(`[stepwise] failed to start ${bundle}:`, error && error.stack ? error.stack : String(error))
  process.exit(1)
})
