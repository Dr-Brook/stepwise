// Phusion Passenger (cPanel's "Setup Node.js App") starts a CommonJS file and
// cannot load ES modules directly, so this thin wrapper is the startup file:
// it hands over to the ESM server bundle built by `bun run build:node`.
import('./dist/server/app.js').catch((error) => {
  console.error('[stepwise] failed to start the server:', error)
  process.exit(1)
})
