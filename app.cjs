// Phusion Passenger (cPanel's "Setup Node.js App") starts a CommonJS file and
// cannot load ES modules directly, so this thin wrapper is the startup file: it
// hands over to the ESM server bundle built by `bun run build:all`.
//
// It logs enough to explain a "503 Service Unavailable" from the web server,
// which is Passenger failing to spawn this process rather than an app response.
const { existsSync } = require('node:fs')
const path = require('node:path')

const bundle = path.join(__dirname, 'dist', 'server', 'app.mjs')

console.log(`[stepwise] startup: node ${process.version}, app root ${__dirname}, env ${process.env.NODE_ENV || 'unset'}`)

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
