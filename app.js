// cPanel's Node.js Selector creates its own app.js — the one that answers
// "It works! NodeJS …" — and points Passenger at it from the application
// root's .htaccess. Shipping this file means the deploy replaces that
// placeholder, so the real app runs whether the panel's "Application startup
// file" says app.js or app.cjs. The logic lives in app.cjs.
//
// It must run both as an ES module (the repository's package.json says
// "type": "module", and the Git deploy copies that file) and as CommonJS (the
// packaged one does not), so it uses import(), which works in either.
//
// If app.cjs itself is missing (a partial deploy), answer with a readable page
// instead of letting Node exit: Passenger turns a dead process into a blank
// 503 that says nothing about why.
import('./app.cjs').catch(async (error) => {
  const http = await import('node:http')
  const message = error && error.message ? error.message : String(error)
  console.error('[stepwise] app.cjs could not be loaded:', error)
  const server = http.createServer((request, response) => {
    response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    response.end(`Stepwise did not start.\n\napp.cjs could not be loaded: ${message}\n`)
  })
  server.on('error', (listenError) => {
    if (listenError.code === 'EADDRINUSE') {
      console.error('[stepwise] the port is already in use, so the app is running; fix the failure logged above.')
      return
    }
    console.error('[stepwise] could not report the failure over HTTP:', listenError.message)
    process.exit(1)
  })
  server.listen(Number(process.env.PORT) || 3000)
})
