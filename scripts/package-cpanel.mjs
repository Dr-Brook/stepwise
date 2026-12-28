// Builds dist/stepwise-cpanel.zip: exactly the files the cPanel application
// root needs, and nothing else. Upload the zip, extract it in the application
// root, then Restart — there is no install step, because shared hosts routinely
// die running `npm install` (CloudLinux memory limits) and this bundle carries
// its own node_modules.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const pkg = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
const out = `${root}dist/cpanel`
const zip = `${root}dist/stepwise-cpanel.zip`

rmSync(out, { recursive: true, force: true })
rmSync(zip, { force: true })
mkdirSync(`${out}/dist`, { recursive: true })

cpSync(`${root}app.cjs`, `${out}/app.cjs`)
// The name cPanel's selector starts by default; without it the placeholder stays.
cpSync(`${root}app.js`, `${out}/app.js`)

// No .htaccess in the bundle: the Node.js Selector owns the application root's
// .htaccess and rewrites it when the app is edited, so shipping one means
// deleting the Passenger configuration and the environment variables from
// Setup Node.js App. The block on /dist and /node_modules is enforced by the
// Node app itself instead, which no web-server config change can undo.

// Only the three runtime dependencies, so the install is small and the
// application root stays within quota.
const dependencies = {}
for (const name of ['@hono/node-server', 'hono', 'mysql2']) dependencies[name] = pkg.dependencies[name]
writeFileSync(
  `${out}/package.json`,
  JSON.stringify(
    {
      name: 'stepwise',
      private: true,
      version: pkg.version,
      scripts: { start: 'node app.cjs' },
      dependencies,
      engines: { node: '>=22' },
    },
    null,
    2,
  ) + '\n',
)

cpSync(`${root}dist/client`, `${out}/dist/client`, { recursive: true })
cpSync(`${root}dist/server`, `${out}/dist/server`, { recursive: true })

// --omit=peer drops mysql2's type-only peer (@types/node), which nothing needs
// at runtime and which is bigger than the rest of the bundle.
execFileSync('npm', ['install', '--omit=dev', '--omit=peer', '--no-audit', '--no-fund', '--no-package-lock'], { cwd: out, stdio: 'inherit' })

// Type declarations and source maps are never loaded at runtime, and the host
// accepts roughly one file per second over FTPS: they were a third of a first
// upload that hit the job's timeout. Prune them before zipping.
let pruned = 0
const prune = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) prune(path)
    else if (/\.d\.(ts|mts|cts)$|\.map$/.test(entry.name)) {
      rmSync(path)
      pruned += 1
    }
  }
}
prune(`${out}/node_modules`)
console.log(`pruned ${pruned} type and source-map files from the bundle`)

execFileSync('zip', ['-qr', zip, '.'], { cwd: out })
console.log(`packaged ${zip}`)
