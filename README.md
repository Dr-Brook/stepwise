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
  `routes/decks.ts` decks, cards, images and session recording (where mastery
  and due dates are updated), `routes/account.ts` the profile and stats.
- `src/app/content/guide.ts` holds the how-to-study chapters shown at `/guide`.
  Each chapter is plain data, so new chapters can be appended without touching
  the page components in `pages/Guide.tsx`.
- `src/app/` is the React app. `pages/Flashcards.tsx`, `Learn.tsx` and
  `Match.tsx` are the study modes; each ends in `components/Summary.tsx`,
  which records the session once. `components/ui.tsx` holds the primitives.
- `src/styles.css` holds the design tokens. Everything rounded is a squircle
  via `corner-shape`; true circles use the `round` class.

## Content rules

`AGENTS.md` holds the standing rules for study material: facts and figures come
from the supplied book sections, cards are one-prompt/one-answer and high yield,
study modes keep retrieval, spacing and interleaving, and guide chapters follow
the book's structure. Decks are added as their chapters arrive, in the book's order;
the Physiology and Anatomy & embryology decks are still provisional until their
sections are supplied.

## Security notes

Every `/api/*` route requires a signed-in user and scopes queries by
`owner_sub`. Mutations must be same-origin. Images are addressed by card row,
never by R2 key. Personalised responses are `Cache-Control: private, no-store`.
