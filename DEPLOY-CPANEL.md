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
`.htaccess`, so uploaded card images, the restart file and the Selector's
Passenger configuration are never removed.

### Leave `.htaccess` alone

The Node.js Selector owns the application root's `.htaccess`: it writes the
Passenger directives there and rewrites the file whenever the app is edited, and
the environment variables added in **Setup Node.js App** live in that
configuration. Neither deploy path ships a `.htaccess` for that reason — a
deployed copy silently removes the Passenger config and the variables, so the
app starts with `process.env` empty and answers 503 while looking perfectly
configured in cPanel.

If the app has stopped starting after an edit in cPanel, open **Setup Node.js
App**, press **Restart** (or re-save the app) to have the Selector write its
`.htaccess` again.

The block on `/dist` and `/node_modules` is enforced by the Node app itself, so
it keeps working whatever happens to the server config.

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

## Moving your library between deployments

The Freebuff site keeps its data in D1 and this deployment in MySQL, so the two
databases cannot be read across. Both runtimes share the same endpoints, so move
the library as a file:

1. On the deployment that has the data: **Settings → Download a backup**. That is
   one JSON file with decks, cards, marks, sessions and card images (images until
   the file reaches 24 MB; anything past that is counted in `imagesSkipped`).
2. On the deployment you are moving to: **Settings → Restore a backup**, pick the
   file. Decks and cards are added with new ids, and marks and sessions are
   remapped onto them. Nothing is deleted, so importing twice gives you two copies.

The starter library is not part of this: a new account is seeded with the 22
decks automatically on first sign-in, so a backup from a seeded account restores
a second copy of those decks. Clear the library first (**Settings → Clear**) if you
want exactly what the file contains.

For a media library larger than 24 MB, re-import the `.apkg` on the new host
instead of moving images through JSON — the importer uploads pictures one card at
a time and has no size limit.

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

## Optional: the AI tutor

The Tutor page answers from the learner's own cards and the app's guide. It calls an
OpenAI-compatible chat endpoint from the **server**, so the key is never in the browser
bundle. Without a key the page explains what to add; every other part of the app works
as before.

Add these to the application environment (cPanel → Setup Node.js App → Environment
variables, or `.env` in the application root) and restart:

```
TUTOR_API_KEY=...            # FIREWORKS_API_KEY or OPENAI_API_KEY also work
TUTOR_MODEL=...              # a chat model id from your provider's catalog
TUTOR_BASE_URL=https://api.fireworks.ai/inference/v1
```

`TUTOR_BASE_URL` defaults to Fireworks' OpenAI-compatible endpoint, so any compatible
provider (or a different Fireworks model) needs only the key and the model id.

Each account may send **60 tutor messages per UTC day**. The counter lives in the
`tutor_usage` table and resets at midnight UTC; flashcards, Learn, Match and the guide
stay unlimited.
