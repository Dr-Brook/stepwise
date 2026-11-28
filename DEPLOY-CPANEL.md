# Deploying Stepwise to cPanel

| | |
|---|---|
| Application root | `/home/itsbrookcom/stepwise.itsbrook.com` |
| Application URL | `https://stepwise.itsbrook.com` |
| cPanel user | `itsbrookcom` |
| Node.js | **22 or 24** — 14 cannot run this app |
| Startup file | `app.cjs` |

Nothing is ever built or installed on the host. `bun install` there is 550 MB
(`wrangler` alone is 176 MB), and `npm install` dies on the account's memory
limit with `Fatal process out of memory: Failed to reserve memory for new V8
Isolate`. So `bun run package:cpanel` produces a self-contained tree — `app.cjs`,
`package.json`, `dist/`, and its own `node_modules` (12 packages, 1.5 MB
zipped) — and that is all that travels.

Two git flows drive it. **B** is automatic on push; **A** pulls on a click.

---

## Option B — GitHub Actions (recommended)

### One-time setup

1. cPanel → **SSH Access → Manage SSH Keys → Generate a New Key** (no
   passphrase) → **Manage → Authorize** → **View/Download** the private key.
2. GitHub repo → **Settings → Secrets and variables → Actions**:

   | Secret | Value |
   |---|---|
   | `SSH_HOST` | the server hostname from cPanel's SSH Access page (not the website domain) |
   | `SSH_PORT` | `22`, unless the host shows another port |
   | `SSH_USER` | `itsbrookcom` |
   | `SSH_KEY` | the whole private key, `-----BEGIN …` through `-----END …` |
   | `APP_ROOT` | `/home/itsbrookcom/stepwise.itsbrook.com` |

3. Push to `main`, or run **Actions → Deploy to cPanel → Run workflow**.

### What it does

`bun install --frozen-lockfile && bun run build:all` → `bun run package:cpanel` →
`rsync --delete` of that tree into `APP_ROOT` → `touch tmp/restart.txt`.

`--delete` prunes stale build files but **excludes** `storage`, `tmp` and
`.htaccess`, so uploaded card images, the restart file and Passenger's
directives are never removed.

---

## Option A — cPanel Git Version Control (pull)

### One-time setup

1. Build and commit the output. `dist/client` and `dist/server` are tracked;
   everything else under `dist/` is ignored.
   ```sh
   bun run build:all
   git add dist/client dist/server app.cjs package.json .cpanel.yml
   git commit -m "Build for cPanel" && git push
   ```
2. cPanel → **Git Version Control → Create**: clone URL, repository path
   `repos/stepwise` (keep it out of the application root).
3. Give the app its dependencies once — extract the bundle straight into the
   application root, because this host cannot install them:
   ```sh
   bun run package:cpanel
   # File Manager: upload dist/stepwise-cpanel.zip to the application root, extract
   ```
   That leaves `node_modules` in place; every deploy after this overwrites
   `app.cjs`, `package.json` and `dist/` and never touches it.
4. **Update from Remote → Deploy HEAD Commit → Restart**.

### Every deploy after that

```sh
bun run build:all
git add dist/client dist/server
git commit -m "Build for cPanel" && git push
```

Then **Update from Remote → Deploy HEAD Commit → Restart**.

Skipping `bun run build:all` is the classic mistake: the pull succeeds and the
app restarts, but `dist/` is whatever was last committed, so the browser keeps
serving the old bundle.

---

## Checking a deploy

```sh
curl -s https://stepwise.itsbrook.com/api/health                                   # {"ok":true}
curl -s -o /dev/null -w '%{http_code}\n' https://stepwise.itsbrook.com/api/me      # 401
```

A page that loads proves little: compare the `index-*.js` hash in the page source
with the one in `dist/client/index.html` for the build you just shipped.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `set_env_vars.py: skipped … environment variable(s)` | a variable *name* is invalid; it must match `[A-Za-z_][A-Za-z0-9_]*` — one row per variable |
| `Permission denied (publickey)` in Actions | key not authorized in cPanel, or `SSH_USER`/`SSH_PORT` wrong |
| `Failed to reserve memory for new V8 Isolate` | something ran `npm` on the host; ship the packaged bundle instead |
| 503 from the web server | app failed to spawn: Node version, missing files, or document root ≠ application root |
| Site shows the old build (Option A) | `dist/` was not rebuilt and committed before the pull |
| `ENOSPC` | disk quota; `storage/` holds the card images |
