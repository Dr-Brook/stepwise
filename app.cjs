// Phusion Passenger (cPanel's "Setup Node.js App") starts a CommonJS file and
// cannot load ES modules directly, so this thin wrapper is the startup file: it
// hands over to the ESM server bundle built by `bun run build:all`.
//
// It also refuses to start on an interpreter this app cannot run on. Without
// this, an old Node (cPanel often defaults to 14) dies inside V8 with
// "Failed to reserve memory for new V8 Isolate", which reads like a hosting
// memory problem rather than a version problem.
const { existsSync } = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const MIN_MAJOR = 22
const major = Number(String(process.versions.node).split('.')[0])
const bundle = path.join(__dirname, 'dist', 'server', 'app.mjs')

console.log(`[stepwise] startup: node ${process.versions.node}, app root ${__dirname}, env ${process.env.NODE_ENV || 'unset'}`)

// Passenger answers 503 with an empty body when the app exits, so a startup
// failure looks exactly like the host being down. Staying up on the port
// Passenger assigned and serving the reason turns that into something the
// person looking at the site can act on.
function fail(title, detail) {
  console.error(`[stepwise] ${title}\n${detail}`)
  // One line of the reason on the page, the whole stack in the log: enough to
  // act on without publishing file paths and internals to every visitor.
  const headline = String(detail)
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  const port = Number(process.env.PORT) || 3000
  const server = http.createServer((request, response) => {
    response.writeHead(500, {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    })
    response.end(`Stepwise did not start.\n\n${title}\n${headline ? `\n${headline}\n` : ''}`)
  })
  server.on('error', (error) => {
    // EADDRINUSE means the bundle had already bound the port before it threw:
    // the process is serving, so exiting would turn a working site into a 503.
    if (error.code === 'EADDRINUSE') {
      console.error('[stepwise] the port is already in use, so the app is running; fix the failure logged above.')
      return
    }
    console.error('[stepwise] could not report the failure over HTTP:', error.message)
    process.exit(1)
  })
  server.listen(port)
}

if (!(major >= MIN_MAJOR)) {
  fail(
    `Node ${process.versions.node} is too old: this app needs Node ${MIN_MAJOR} or newer.`,
    'It uses ESM imports, the global Fetch API and node: builtins that older releases do not have.\n\n' +
      'Fix: cPanel -> Setup Node.js App -> change this application to Node 22 (or 24), then Restart. ' +
      'If that version is not in the list, the host has not enabled it and the app cannot run here.',
  )
} else if (!existsSync(bundle)) {
  fail(
    `missing ${bundle}`,
    'The app files were not uploaded into the application root, or the bundle was not built.',
  )
} else {
  if (!existsSync(path.join(__dirname, 'node_modules', 'hono'))) {
    console.error('[stepwise] node_modules/hono is missing — upload the packaged node_modules, or run "npm install --omit=dev" in this folder.')
  }

  import('./dist/server/app.mjs').catch((error) => {
    fail(
      `the server bundle threw while loading`,
      error && error.stack ? error.stack : String(error),
    )
  })
}
