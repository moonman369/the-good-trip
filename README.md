# The Good Trip

A small, offline-first portal for personal trips. Today it holds one trip, **Kashi Yatra**
(18–22 Dec 2026). Each further trip is a JSON file; the app code doesn't change.

```
frontend/   Vite + React + TypeScript SPA (PWA), vercel.json
backend/    Express + TypeScript API, MongoDB, seed/ (trip JSON files), Dockerfile
legacy/     Kashi-Yatra_v2.html — the original single-file app, unchanged. It is the fallback.
.github/    deploy-backend.yml: test, build, push to GHCR, deploy to the Oracle VM
docs/       deploy guides (backend on Oracle, frontend on Vercel)
```

**Pages:** `/` is a public landing page and `/login` is sign-in (username + password). After that come `/trips` (My trips) and
`/trips/:slug` with its Itinerary / Expenses / Backup views. Without signing in, you only see the landing and login pages.

**The first visit needs a network connection.** Sign in and open a trip once. After that the app shell,
the trip and all your data are on the device, and the itinerary, checklist, notes, expenses and
export all work with no signal. Map links open Google Maps, which needs data. Restoring a backup
needs a connection, because it writes to the database first.

See `docs/EVALUATION.md` for the state of the code before the sign-in change and the plan that was followed.

---

## What changed compared with the legacy page

The Kashi page looks and behaves like `legacy/Kashi-Yatra_v2.html`, with these differences:

| Area | Change |
|---|---|
| Trips | The itinerary is data (`backend/seed/kashi-yatra.json`), generated from the legacy file by `npm run extract-legacy`. A test diffs every title, time, description and map query against the legacy file. |
| Return-day rules | The legacy `if (d === end)` / `else if (d === 21)` code is now data: items with `showWhen: "returnDay" \| "notReturnDay"` and `note.whenReturnDay` / `note.whenNotReturnDay`. A test replays the legacy `show()` for both return choices and checks the output is identical. |
| **Editable spots** | Tap **✎ Edit this day** under a day's checklist. Each spot gets **Edit** (time, title, description, map search), **↑ / ↓**, **Skip / Unskip** and **Delete** (with a confirm). Below the list are **+ Add spot** and **Edit day details** (title, subtitle, and the day note currently shown, which sits under the subtitle as a collapsed **If delayed**). Skipped spots are greyed out and not counted in "n of m done". A spot with no map search has no Map link. Edits are hidden behind the toggle so the everyday checklist looks exactly like the legacy page. |
| Visit status and moving spots | Each spot has a grip (⠿). Tap it for **Mark as** Unvisited / Visited / Revisit and **Move to** another day; or drag the grip onto a day tab (mouse, touch or pen; on a phone the drag doesn't scroll the page). A moved spot goes in by its start time on the new day, keeps its visited mark, and an **Undo** appears for 8 seconds. Visited is still the checkbox (the `done` map); Revisit is saved on the spot (`revisit: true`) and counted next to "n of m done". |
| Your itinerary copy | The itinerary lives in *your* trip state (`days`). It's copied from the trip on first open, and from then on your copy is what's shown. Re-seeding a trip never touches it. **Backup → Reset itinerary to original** copies the trip's plan back (checkmarks, notes and expenses stay). Like a restore, it asks for your password, which the server checks, and saves to the database, so it needs a connection. |
| Navigation | Itinerary / Expenses / Backup are real URLs (`/trips/kashi-yatra`, `/expenses`, `/backup`). They're links with `aria-current="page"`, styled like the legacy pressed buttons. All three panels stay mounted, as in the legacy file, so a half-typed expense survives switching views. |
| Header | Added "← All trips". The header date and weekday labels are computed from the dates. The sticky day-tab offset is measured from the app nav, not hard-coded. |
| Status line | "Saved on this device · Synced 2 min ago / Sync pending (offline)", or "Sync failed. Your data is safe on this device.", followed by the legacy sentences about offline use, map links and IST. The legacy "Browser storage unavailable…" error is kept. |
| Theme | App-wide setting (`localStorage["tgt:theme"]`, default dark), applied before first paint. |
| Notes | Limited to 20,000 characters (the server limit). The legacy page had no limit. |
| Backups | Export format v2: `{ format: "the-good-trip-backup", version: 2, tripSlug, exportedAt, theme, state }`, where `state` includes your itinerary. Restore still accepts **legacy v1** Kashi backups (day-of-month `end`/`day` and title-keyed checkmarks are converted). Backups with no `days` (v1, or older v2) get the trip's original itinerary. Restore is strict, as in the legacy page; reading saved state is lenient. Restore also asks for your password and overwrites the database (see below). |
| Legacy storage | The old page stored data under `kashi26` on whatever origin it was opened from. Browsers can't share that between origins, so move your data across with **Export** on the old page and **Restore** on the new one. |

### Sign-in (JWT)

- One owner, from env: `OWNER_USERNAME` and `OWNER_PASSWORD`. `POST /api/auth/login {username, password}` compares both
  with `crypto.timingSafeEqual` (each side SHA-256 hashed first). Any failure gets the same message: "Invalid username or password".
  10 failed attempts per 15 minutes per IP, then 429. Successful sign-ins don't count, so signing in on several devices never locks you out.
- On success the API returns `{token}`: a JWT (HS256, `JWT_SECRET`, 30 days). The API won't start if `JWT_SECRET` is shorter
  than 32 characters. The browser keeps the token in `localStorage["tgt:token"]`, and `frontend/src/lib/api.ts` sends it as
  `Authorization: Bearer …`.
- **Every `/api/trips…` route needs the token.** Only `/api/health` and `/api/auth/login` are public.
- A **401** from the API deletes the token and goes to `/login`. **Being offline never signs you out.**
- The route guard on `/trips` and `/trips/*` only checks that a token *exists*. Your cached trip therefore opens offline even
  if the 30-day token has expired; the first online request then sends you to `/login`.
- **Sign out** (on My trips) deletes the token. Trip data stays on the device. To sign out every device, change `JWT_SECRET`.

### Sync (kept deliberately simple)

- Every change is written to `localStorage` (`tgt:state:<slug>`) immediately. Then one `PUT /api/trips/:slug/state` is sent
  about 1.5 s after the last change. It's sent again on the next change, or when the browser comes back online.
- When a trip opens, the app `GET`s the server copy, which is how a new device loads your data. If the server copy is newer
  and this device has unsynced changes, you get `confirm("Use the newer data from the server?")`. **OK** takes the server data;
  **Cancel** keeps this device's data, which then overwrites the server. With nothing unsynced, the newer copy is taken silently.
- The server refuses (409) a PUT whose `updatedAt` is older than the stored one, and the client shows the same prompt.
  This is last-write-wins. Nothing is merged field by field.

### Restoring a backup writes to the database

1. Choose the file. It's validated strictly (v1 and v2), then the usual confirm shows the completed, expense and total counts.
2. A small password form appears. The app calls `POST /api/trips/:slug/state/restore` with `{password, state}`.
3. The **server** checks the password against `OWNER_PASSWORD` (timing-safe), validates the state with the same strict rules as
   PUT, and replaces the stored state with a fresh `updatedAt`, so other devices pick it up. A wrong password gives 403
   and changes nothing. The same rate limit as login applies.
4. Only after the server says OK is this device's copy replaced: "Backup restored and saved to the database."
   A wrong password shows "Wrong password. Nothing was changed." Offline or any other failure shows
   "Connect to the internet to restore a backup." In those cases nothing changes, locally or in the database.

---

## Local development

Needs Node 22+ and Docker.

Each app has its own env example: `backend/.env.example` and `frontend/.env.example`.

```sh
cp backend/.env.example backend/.env    # loaded automatically outside production
```

For local dev, edit `backend/.env`:
- Remove `NODE_ENV=production`.
- Set `OWNER_USERNAME`, `OWNER_PASSWORD`, and a `JWT_SECRET` of 32+ characters.
- Either leave `MONGO_URL` empty (it then uses the dev container) or paste your Atlas URL. The line must read
  `MONGO_URL=mongodb…` with a single `=`.
- Set `CORS_ORIGIN` to empty, because the Vite proxy makes the API same-origin.
- If Atlas fails with `querySrv ECONNREFUSED`, set `MONGO_DNS_SERVERS=8.8.8.8,1.1.1.1`.

The frontend needs no env file locally. `VITE_API_URL` stays empty, so `/api` goes through the Vite proxy.

```sh
docker compose -f docker-compose.dev.yml up -d      # local MongoDB on 127.0.0.1:27017 (skip if you use Atlas)

cd backend
npm install
npm run seed                                        # upsert backend/seed/*.json (needs only the Mongo settings)
npm run dev                                         # API on http://localhost:4000

cd ../frontend
npm install
npm run dev                                         # http://localhost:5173, proxies /api to :4000
```

Open http://localhost:5173 → **Sign in** with `OWNER_USERNAME` / `OWNER_PASSWORD` → My trips → Kashi Yatra.
Vite allows only one dev server per project. If `npm run dev` says "Found another Vite dev process", one is already running.

Offline and the service worker only work in a build: `npm run build && npm run preview` (http://localhost:4173, also proxies `/api`).

### Tests

```sh
docker compose -f docker-compose.dev.yml up -d   # backend API tests need a local MongoDB
cd backend  && npm test     # login, 401 on every /api/trips route, restore 403/200, PUT/409, seed counts and exact text vs legacy
cd frontend && npm test     # route guard, restore flow (wrong password/offline/OK), money/date helpers, return-day rules,
                            # backup import (v1, v2, no days), editable-spot actions
```

The backend API tests use a throwaway database (`tgt_test_*`, dropped afterwards) on `mongodb://127.0.0.1:27017`, or on
`TEST_MONGO_URL` if set. They never read `MONGO_URL`, so they can't touch Atlas. Both suites read
`legacy/Kashi-Yatra_v2.html` and `backend/seed/kashi-yatra.json`, so run them from a full checkout.

---

## How to add a new trip

1. Copy `backend/seed/kashi-yatra.json` to `backend/seed/<your-slug>.json`.
2. Edit the data:
   - `slug` (unique, lowercase-with-dashes), `title`, `tagline`, `startDate`, `endDate`.
   - `returnOptions`: the possible return dates (each must be one of the `days`). The "Return evening" picker only appears when there is more than one. Set `defaultReturn` to one of them.
   - `homeBase` (header directions link), `mapSuffix` (appended to every map search), `timezoneLabel`.
   - `notesSummary`, `notesIntro`, `notesPlaceholder`, `expenseNamePlaceholder`, `expenseCategories`.
   - `days[]`: `date`, `title`, `subtitle`, `items[]` (`id` unique within the day, `time`, `title`, `description`, optional `mapQuery`, optional `showWhen`), optional `note`.
   - `published: true`.
3. *(Optional)* Hero art: add an SVG component to the `heroes` map in `frontend/src/components/Hero.tsx` and set `heroArt` to its key. An unknown key gets the generic hero.
4. Load it: `cd backend && npm run seed` (locally), or just restart the backend in production (`SEED_ON_START=true`). The seed validates every file and is idempotent.

Itinerary, editable spots, expenses, backup and sync need no code changes. To change a trip later,
edit its JSON and re-seed. People who have already opened the trip keep their own copy of the
itinerary. They can pick up the new plan with **Backup → Reset itinerary to original**.

---

## Deploy

**Backend on Oracle Cloud, frontend on Vercel, data in MongoDB Atlas.**
- Backend: [docs/deploy-backend-oracle.md](docs/deploy-backend-oracle.md). Docker container behind host nginx + certbot at `https://api.thegoodtrip.moonman.in`.
- Frontend: [docs/deploy-frontend-vercel.md](docs/deploy-frontend-vercel.md). Root Directory `frontend`, `VITE_API_URL=https://api.thegoodtrip.moonman.in`.
- The two connect through `VITE_API_URL` (frontend, set at build time) and `CORS_ORIGIN` (backend, the Vercel URL).

The backend deploys automatically. On a push to `main` that touches `backend/`, GitHub Actions tests it, builds a multi-arch
image (amd64 + arm64) and pushes it to GHCR. It then runs `docker-compose.yml` (backend only) on the VM. The VM's secrets
live in `.env` in its deploy directory. The workflow's own settings (`VM_HOST`, `VM_USER`, `VM_SSH_KEY`, `VM_APP_DIR`)
are GitHub repository secrets. Vercel builds the frontend on every push.

---

## Decisions and notes

- **Status line wording**: "Saved in this browser." became "Saved on this device · …", as the spec asked. The remaining legacy sentences are unchanged.
- **Sync conflict check**: the server compares `updatedAt` timestamps (an older write is refused). A `baseUpdatedAt` handshake and `?force` were dropped to keep things simple.
- **Token in localStorage**: simple, and it works offline. There's no CSRF risk, because browsers never attach the
  `Authorization` header on their own. The trade-off is that a script injected into the page could read the token. The app
  renders no HTML from data (no `dangerouslySetInnerHTML`), which limits that risk.
- **Login rate limit** counts failed attempts only (`skipSuccessfulRequests`). Signing in on several devices never locks you out.
- **Restore** stores the restored state with the server's current time as `updatedAt`, so it replaces even a newer copy and other devices adopt it.
- **v1 backups** are accepted only on the `kashi-yatra` trip, because their day numbers mean December 2026. Unknown legacy checkmark keys are dropped.
- **Dropped from the original brief** for simplicity: the conflict dialog, retry/backoff, bcrypt and hash script, cookie
  sessions, `/auth/me` and `/auth/logout`, pino and mongodb-memory-server.
- `trips` has a unique index on `slug`. `tripStates` has a unique index on `(ownerId, tripSlug)`. `ownerId` is always `"owner"` for now.
