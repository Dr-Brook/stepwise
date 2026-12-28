# Deploying Stepwise to cPanel

| | |
|---|---|
| Application root | `/home/itsbrookcom/stepwise.itsbrook.com` |
| Application URL | `https://stepwise.itsbrook.com` |
| cPanel user | `itsbrookcom` |
| Node.js | **22 or 24** — 14 cannot run this app |
| Startup file | `app.cjs` — the tree also ships `app.js`, a shim for the name cPanel's selector uses by default |

Nothing is ever built or installed on the host. `bun install` there is 550 MB
(`wrangler` alone is 176 MB), and `npm install` dies on the account's memory
limit with `Fatal process out of memory: Failed to reserve memory for new V8
Isolate`. So `bun run package:cpanel` produces a self-contained tree — `app.cjs`, `app.js`,
`package.json`, `dist/`, and its own `node_modules` (12 packages, 1.5 MB
zipped) — and that is all that travels.

Two deploy flows drive it. **B** is automatic on push over FTPS and needs no
SSH; **A** pulls on a click through cPanel Git Version Control (a public
repository needs no shell access; a private one needs credentials or SSH).

---

## Option B — GitHub Actions over FTPS (recommended, no SSH)

### One-time setup

> Deploying the test site (`stepwisetest.itsbrook.com`) instead of the main site?
> Its application root, `APP_ORIGIN`, FTP account and `FTP_SERVER_DIR` differ —
> see the note after step 3 below before you start.

1. cPanel → **FTP Accounts → Add FTP Account**. Create a dedicated deployment
   account, not the cPanel login:
   - **Log in:** `deploy@stepwise.itsbrook.com` (or your choice)
   - **Directory:** `stepwise.itsbrook.com` (cPanel may display the full path
     `/home/itsbrookcom/stepwise.itsbrook.com`); this is the application root
   - **Password:** a strong, unique password

   Keep the account **jailed at the application root**: its Directory is
   `stepwise.itsbrook.com`, not the account home. Otherwise the deploy needs
   write access to the whole home just to reach the app. If the account list
   instead shows a path under `public_html`, delete the account and create it
   again — cPanel cannot move an existing FTP account. On the delete prompt
   choose **Delete Account** (keeps the files), never **Delete Account and
   Files**, which removes the folder.

   The hostname is the **server hostname** from cPanel → **Server Information**
   → **Hostname** — `gin.hostns.io` on this account. FTPS has no SNI, so the
   certificate only verifies for that name, and `ftp.stepwise.itsbrook.com` has
   no DNS record at all. Optionally prove the login before the first run with
   `curl --ssl-reqd -u 'deploy@stepwise.itsbrook.com' -l 'ftp://gin.hostns.io/'`,
   or in FileZilla with protocol **FTP**, encryption **Require explicit FTP over
   TLS**, port **21**. `530` is a credential problem; a certificate error means
   `FTP_SERVER` is the wrong name for the certificate.

   Spell the name exactly: `host gin.hostns.io` must answer `91.204.209.21`.
   `Host gin.hostns.io not found: 3(NXDOMAIN)` means a typo, and that is what
   FileZilla reports as `EAI_NONAME - Neither nodename nor servname provided`,
   or curl as `curl: (6) Could not resolve host`. The name is `hostns` —
   h-o-s-t-n-s; the usual typo inserts a `d` (`hosdtns`). Do not fall back to
   the IP address: the certificate is issued to the name only, so FTPS
   verification rejects it.

   If FileZilla ends on **Could not connect to server** after a few **Waiting to
   retry…** lines, it has given up on the name it was given — retrying cannot fix
   that, so edit the **Host** and reconnect. Its **Quickconnect** bar (just under
   the toolbar) and **File → Site Manager → Host** are separate fields; fix
   whichever you typed the name into.
2. GitHub repo → **Settings → Secrets and variables → Actions**:

   | Secret | Value |
   |---|---|
   | `FTP_SERVER` | the server hostname only — `gin.hostns.io` on this account — with no `ftp://` and no path. The certificate only verifies for that name |
   | `FTP_USERNAME` | the dedicated FTP username, e.g. `deploy@stepwise.itsbrook.com` |
   | `FTP_PASSWORD` | that FTP account's password |

   On the **Variables** tab:

   | Variable | Value |
   |---|---|
   | `FTP_SERVER_DIR` | the application root as the FTP account sees it: `/` if the account is rooted at the app root, otherwise `/stepwise.itsbrook.com` (the path from the FTP home to the app root) |
   | `FTP_PORT` | optional; leave unset for `21`, or set another explicit-FTPS port |

3. Push to `main`, or run **Actions → Deploy to cPanel → Run workflow**.

**Deploying the test site (`stepwisetest.itsbrook.com`) instead.** Its DNS and
certificate already exist, but no application is behind it — every URL returns a
LiteSpeed `404`. Create a document root for the subdomain
(normally `/home/itsbrookcom/stepwisetest.itsbrook.com`, outside `public_html` —
read the exact path in **Domains**), a Node.js app there with `APP_ORIGIN=https://stepwisetest.itsbrook.com`, and an FTP account
jailed at that folder (`deploytest@stepwisetest.itsbrook.com`). Then
`FTP_USERNAME=deploytest@stepwisetest.itsbrook.com`, that account's password, and
`FTP_SERVER_DIR=/`; `FTP_SERVER` stays `gin.hostns.io`. Secrets are
repository-wide, so the workflow deploys to one site at a time.

### What it does

The typecheck and tests run first (`.github/workflows/checks.yml`); if either
fails, nothing is uploaded. Then
`bun install --frozen-lockfile && bun run build:all` → `bun run package:cpanel` →
`lftp` connects with explicit FTPS and mirrors the packaged `dist/` and
`node_modules/`, replaces `app.cjs`, `app.js` and `package.json`, then replaces
`tmp/restart.txt` so Passenger reloads. The package carries its own
`node_modules`, so the host never runs `npm install`.

Only the packaged runtime tree is touched. `.htaccess`, `storage`, and the app's
`tmp` directory are server-owned: the workflow mirrors `dist/` and
`node_modules/` separately instead of the whole application root, so the
Selector's Passenger configuration and the learner's uploaded images are never
deleted. Replacing `app.cjs`, `app.js` and `package.json` and uploading the restart file
are the only writes outside those two directories.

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

> This option needs cPanel's **Git Version Control** (not enabled on every
> managed plan). A public repository can be cloned and deployed from that UI;
> a private one needs credentials or shell/SSH access. Without SSH, use Option B.

### One-time setup

1. Build and commit the output. `dist/client` and `dist/server` are tracked;
   everything else under `dist/` is ignored.
   ```sh
   bun run build:all
   git add dist/client dist/server app.cjs app.js package.json .cpanel.yml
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
   `app.cjs`, `app.js`, `package.json` and `dist/` and never touches it.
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
serving the old bundle. The **Committed build** workflow rebuilds on every push and
fails when the committed `dist/` does not match the source.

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
curl -s https://stepwise.itsbrook.com/api/health                               # {"ok":true} — the app is serving
curl -s -o /dev/null -w '%{http_code}\n' https://stepwise.itsbrook.com/api/me   # 401 signed out
```

For the test site, the same commands with `stepwisetest.itsbrook.com`; they return
LiteSpeed's `404` until that site's cPanel application exists.

On Windows these fail in **Windows PowerShell** (the default shell on Windows 10
and 11): `curl` there is an alias for `Invoke-WebRequest`, so `-s`/`-o`/`-w` mean
something else (`A drive with the name 'https' does not exist`), and `grep` does
not exist. Use `curl.exe` — the real curl that ships with Windows 10 (1803+) and
11 — and `NUL` for `/dev/null`. PowerShell 7 dropped the alias, but `curl.exe` is
right in both; the `` `n `` in the second command is PowerShell's newline:

```powershell
curl.exe -s https://stepwise.itsbrook.com/api/health                        # {"ok":true}
curl.exe -s -o NUL -w "%{http_code}`n" https://stepwise.itsbrook.com/api/me  # 401
$page = (curl.exe -s https://stepwise.itsbrook.com/) -join "`n"
[regex]::Match($page, 'assets/index-[^"]+\.js').Value                      # assets/index-<hash>.js
```

Read the body when `/api/me` is not 401: `503 database_missing` means no database
variables are set; `503 database_unreachable` means they are set but MySQL refused
the connection, and the JSON names the MySQL error code (`ER_ACCESS_DENIED_ERROR`
= wrong password or the user is not attached to that database, `ER_BAD_DB_ERROR`
= wrong database name, `ECONNREFUSED`/`ETIMEDOUT` = wrong host).

A page that loads proves little. With Option B, the Actions run prints
`Client entry: assets/index-<hash>.js`; compare it with the script tag in the
live page source after a hard refresh, and do not compare against your local
`dist/client` — that flow builds in CI and never rebuilds your working tree.
With Option A, compare the live script tag against `dist/client/index.html` at
the commit you pulled, since that path deploys the committed build.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `set_env_vars.py: skipped … environment variable(s)` | a variable *name* is invalid; it must match `[A-Za-z_][A-Za-z0-9_]*` — one row per variable |
| `FTP_SERVER (…) does not resolve in DNS` (workflow), `EAI_NONAME …` / `Could not resolve host` / `Host … not found: 3(NXDOMAIN)` | the name is misspelled or prefixed with `ftp.` — the connection never reached the server. `host gin.hostns.io` must answer `91.204.209.21`. Do not use that IP instead: the certificate is valid only for the name |
| `530 Login authentication failed` | wrong `FTP_USERNAME`/`FTP_PASSWORD`; use the dedicated FTP account, not the cPanel login |
| `Certificate verification failed` | `FTP_SERVER` does not match the certificate; use the server hostname shown in cPanel. If the name is right and it still fails, the certificate has lapsed — ask the host to renew it |
| `550` or `Access failed` during the mirror | the FTP account cannot write the application root; check its directory and `FTP_SERVER_DIR` |
| `Failed to reserve memory for new V8 Isolate` | something ran `npm` on the host; ship the packaged bundle instead |
| 503 from the web server | app failed to spawn: Node version, missing files, or document root ≠ application root |
| Site shows the old build (Option A) | `dist/` was not rebuilt and committed before the pull |
| Site shows the old build (Option B) | check the Actions log, compare the `index-*.js` hash, then Restart the app in **Setup Node.js App** if `tmp/restart.txt` did not reload it |
| Green run but the site never changes | wrong `FTP_SERVER_DIR`: the upload landed in a nested `stepwise.itsbrook.com/` (or the FTP home) instead of the app root. Use the path the FTP account sees — usually `/` — delete the stray folder, and re-run |
| `503 {"error":"database_missing"}` | the app is running but has no database: add `DATABASE_URL` or `DB_HOST`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` in **Setup Node.js App → Environment variables** and restart |
| `503 {"error":"database_unreachable"}` | the variables are set but MySQL refused: read the code in the body (`ER_ACCESS_DENIED_ERROR` password or user not attached, `ER_BAD_DB_ERROR` database name, `ECONNREFUSED`/`ETIMEDOUT` host), fix it, restart |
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
