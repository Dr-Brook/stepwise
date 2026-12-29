# Stepwise

A USMLE Step 1 flashcard study app: a starter library covering the blueprint
subjects, public health sciences and a lab-values drilling deck, three study modes (flashcards, multiple-choice learn and a timed match
game), per-card mastery with a light spaced-repetition schedule, streaks, and a
progress page with an activity heatmap and accuracy history. Cards can carry an
image. It runs on Freebuff Sites with Sign in with Freebuff, D1 for data and R2
for images, and everything is scoped to the signed-in user.

The product name is `BRAND` in `src/shared/types.ts`; the exam label is `TRACK`
there too. Change them once.

## Run it

```sh
bun install
bun run dev        # http://localhost:5173 with local D1 and R2 (Miniflare)
bun run build      # dist/client (assets) + dist/study/index.js (Worker)
```

On localhost without a `FREEBUFF_CLIENT_ID`, the app signs you in as a local
development user so everything works before auth is provisioned. A new
account is seeded with the twenty-two USMLE Step 1 starter decks, filed by book
section, chapter and topic; Settings can restore
or clear them. Seeded decks start with no progress, so mastery and due dates
only ever reflect real study sessions.

## Connect it to Freebuff

1. `sites_create`, then `sites_add_storage` for D1 named `DB` and R2 named `FILES`.
2. `sites_enable_auth` (pass `http://localhost:5173` as the local origin while
   developing). Copy the development variables into `.dev.vars` (see
   `.dev.vars.example`) to use real accounts locally.
3. `bun run build`, then `sites_deploy` with `deploy.json`.

## Where things are

- `src/worker/` is the Hono API. `db.ts` owns the schema (created on first
  request) and the streak maths, `seed.ts` the USMLE Step 1 starter decks,
  `auth.ts` the Freebuff integration and the loopback-only development user,
  `routes/decks.ts` decks, cards and images, `routes/study.ts` the daily mixed
  review, most-missed cards and study plan, `routes/account.ts` the profile and
  stats. `record.ts` saves answers as they are given; `schedule.ts` turns each one
  into mastery and a due date, with less credit for Learn and Match than for
  recall, and no interval past half the time left before the exam.
- `src/app/content/guide.ts` holds the how-to-study chapters shown at `/guide`.
  Each chapter is plain data, so new chapters can be appended without touching
  the page components in `pages/Guide.tsx`.
- `src/app/` is the React app. `pages/Flashcards.tsx`, `Learn.tsx` and
  `Match.tsx` are the study modes and `Study.tsx` the rounds that mix decks. Each
  saves through `lib/recorder.ts` and ends in `components/Summary.tsx`.
  `lib/question.ts` writes Learn's questions and picks their wrong options.
  `components/ui.tsx` holds the primitives.
- `src/app/content/vignettes.ts` holds Learn's clinical vignettes. Each restates
  one starter card and may use only the facts on it.
- `src/styles.css` holds the design tokens. Everything rounded is a squircle
  via `corner-shape`; true circles use the `round` class.

## Content rules

`AGENTS.md` holds the standing rules for study material: facts and figures come
from the supplied book sections, cards are one-prompt/one-answer and high yield,
study modes keep retrieval, spacing and interleaving, and guide chapters follow
the book's structure. Decks are added as their chapters arrive, in the book's order;
the Physiology and Anatomy & embryology decks are still provisional until their
sections are supplied.

## cPanel (Node + MySQL)

The `server/` directory is a second runtime for the same Hono routes, for a
cPanel host that offers **Setup Node.js App** (CloudLinux's Node.js Selector,
which runs Node behind Phusion Passenger). There, MySQL replaces D1, a storage
directory replaces R2, and password sessions replace Sign in with Freebuff.

```sh
bun run build:all          # dist/client (app) + dist/server/app.mjs (Node bundle)
bun run package:cpanel     # dist/stepwise-cpanel.zip — the files a cPanel app needs
DATABASE_URL=mysql://user:pass@localhost/stepwise bun start
```

On cPanel: application root outside `public_html`, **Node 22 or 24**, **Application
startup file** `app.cjs` (Passenger cannot load ES modules, so this CommonJS
wrapper loads the ESM bundle). The tree also carries `app.js`, the name cPanel's
Node.js Selector points Passenger at by default: it is a shim that requires
`app.cjs`, so a deploy replaces cPanel's "It works!" placeholder even when that
setting is left alone. `bun run package:cpanel` writes `dist/stepwise-cpanel.zip`
holding `app.cjs`, `app.js`, `package.json`, `dist/` and its own `node_modules`; extract it
into the application root before creating the app, and there is **no install
step** — shared hosts hit their memory limit running `npm install`. Environment variables:
`DATABASE_URL` (or `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_PORT`),
`APP_ORIGIN` (your `https://` origin, used for the session cookie and the
same-origin check), and optionally `STORAGE_DIR` (default `./storage`) and
`CLIENT_DIR` (default `./dist/client`). Do not set `PORT`; Passenger assigns the
socket. Check the deployment with `curl -i https://your-domain/api/health` (the
app is serving) and `curl -i https://your-domain/api/me` (401 once MySQL is
configured; 503 `database_missing` means the DB variables are missing).

The importer writes every card through the same `/api/decks` endpoints, so it
needs no changes; keep the storage directory and the database inside the
account's disk quota. `DEPLOY-CPANEL.md` covers deploying from GitHub: Actions over FTPS on every
push (no SSH), or cPanel's Git Version Control with a pull.

## Security notes

Every `/api/*` route requires a signed-in user and scopes queries by
`owner_sub`. Mutations must be same-origin. Images are addressed by card row,
never by R2 key. Personalised responses are `Cache-Control: private, no-store`.
