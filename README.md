# The Good Trip

A small, offline-first portal for personal trips. Today it holds one trip, **Kashi Yatra**
(18–22 Dec 2026). Each further trip is a JSON file; the app code doesn't change.

```
frontend/   Vite + React + TypeScript SPA (PWA), Dockerfile, nginx.conf
backend/    Express + TypeScript API, MongoDB, seed/ (trip JSON files)
legacy/     Kashi-Yatra_v2.html — the original single-file app, unchanged. It is the fallback.
deploy/     host nginx example, Mongo init script, Mongo backup script
```

**The first visit needs a network connection.** After a trip page has loaded once, the app shell,
the trip and all your data are on the device. The itinerary, checklist, notes, expenses and
backup all work with no signal. Map links open Google Maps, which needs data.

---

## What changed compared with the legacy page

The Kashi page looks and behaves like `legacy/Kashi-Yatra_v2.html`, with these differences:

| Area | Change |
|---|---|
| Trips | The itinerary is data (`backend/seed/kashi-yatra.json`), generated from the legacy file by `npm run extract-legacy`. A test diffs every title, time, description and map query against the legacy file. |
| Return-day rules | The legacy `if (d === end)` / `else if (d === 21)` code is now data: items with `showWhen: "returnDay" \| "notReturnDay"` and `note.whenReturnDay` / `note.whenNotReturnDay`. A test replays the legacy `show()` for both return choices and checks the output is identical. |
| **Editable spots** | Tap **✎ Edit this day** under a day's checklist. Each spot gets **Edit** (time, title, description, map search), **↑ / ↓**, **Skip / Unskip** and **Delete** (with a confirm). Below the list are **+ Add spot** and **Edit day details** (title, subtitle, and the day note currently shown). Skipped spots are greyed out and not counted in "n of m done". A spot with no map search has no Map link. Edits are hidden behind the toggle so the everyday checklist looks exactly like the legacy page. |
| Your itinerary copy | The itinerary lives in *your* trip state (`days`). It's copied from the trip on first open, and from then on your copy is what's shown. Re-seeding a trip never touches it. **Backup → Reset itinerary to original** copies the trip's plan back (checkmarks, notes and expenses stay). |
| Navigation | Itinerary / Expenses / Backup are real URLs (`/trips/kashi-yatra`, `/expenses`, `/backup`). They're links with `aria-current="page"`, styled like the legacy pressed buttons. All three panels stay mounted, as in the legacy file, so a half-typed expense survives switching views. |
| Header | Added "← All trips". The header date and weekday labels are computed from the dates. The sticky day-tab offset is measured from the app nav, not hard-coded. |
| Status line | "Saved on this device · Synced 2 min ago / Sync pending (offline) / Sign in to sync", or "Sync failed. Your data is safe on this device.", followed by the legacy sentences about offline use, map links and IST. The legacy "Browser storage unavailable…" error is kept. |
| Theme | App-wide setting (`localStorage["tgt:theme"]`, default dark), applied before first paint. |
| Notes | Limited to 20,000 characters (the server limit). The legacy page had no limit. |
| Backups | Export format v2: `{ format: "the-good-trip-backup", version: 2, tripSlug, exportedAt, theme, state }`, where `state` includes your itinerary. Restore still accepts **legacy v1** Kashi backups (day-of-month `end`/`day` and title-keyed checkmarks are converted). Backups with no `days` (v1, or older v2) get the trip's original itinerary. Restore is strict, as in the legacy page; reading saved state is lenient. |
| Legacy storage | The old page stored data under `kashi26` on whatever origin it was opened from. Browsers can't share that between origins, so move your data across with **Export** on the old page and **Restore** on the new one. |

### Sync (kept deliberately simple)

- Every change is written to `localStorage` (`tgt:state:<slug>`) immediately. Local data is the source of truth.
- When you're signed in, one `PUT /api/trips/:slug/state` is sent about 1.5 s after the last change. It is sent again on the next change or when the browser comes back online. There are no retry timers.
- When you open a trip while signed in, the app `GET`s the server copy. If the server copy is newer and this device has unsynced changes, you get `confirm("Use the newer data from the server?")`. **OK** takes the server data. **Cancel** keeps this device's data, which then overwrites the server. If this device has no unsynced changes, the newer server copy is taken without asking.
- The server refuses (409) a PUT whose `updatedAt` is older than the stored one, and the client shows the same prompt. This is last-write-wins. Nothing is merged field by field.
- Signed out, everything works locally. The status line says "Sign in to sync".

### Auth

One owner. `OWNER_PASSWORD` (env) is checked with a timing-safe compare. A successful sign-in sets one
signed, `httpOnly`, `SameSite=Lax` cookie (`Secure` in production) that lasts 30 days. Login is
rate-limited to 10 attempts per 15 minutes per IP. To sign out everywhere, change `SESSION_SECRET`.

---

## Local development

Needs Node 22+ and Docker.

```sh
docker compose -f docker-compose.dev.yml up -d      # MongoDB on 127.0.0.1:27017 (no auth)

cd backend
npm install
echo "OWNER_PASSWORD=dev" > .env                    # optional: enables sign-in locally
npm run seed                                        # upsert backend/seed/*.json
npm run dev                                         # API on http://localhost:4000

cd ../frontend
npm install
npm run dev                                         # http://localhost:5173, proxies /api to :4000
```

Backend defaults for development: `MONGO_URL=mongodb://127.0.0.1:27017/the-good-trip`, plus a fixed
development-only `SESSION_SECRET`. In production every variable must be set (see `.env.example`).

### Tests

```sh
cd frontend && npm test     # money/date helpers, return-day rules vs legacy show(), backup import (v1, v2, no days), editable-spot actions
cd backend  && npm test     # seed item counts (7/9/8/4) and exact text match against the legacy file
```

Both test suites read `legacy/Kashi-Yatra_v2.html` and `backend/seed/kashi-yatra.json`, so run them from a full checkout.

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

## Deploy (Oracle Cloud VM, ARM64 or x86)

All base images (`node:22-alpine`, `nginx:alpine`, `mongo:8`) are multi-arch. The stack binds only
to `127.0.0.1:${WEB_PORT}`. Your existing host nginx terminates TLS and routes the subdomain to it.

```sh
# on the VM (Docker + compose plugin installed)
git clone <repo-url> /opt/the-good-trip && cd /opt/the-good-trip
cp .env.example .env
openssl rand -hex 32     # use for SESSION_SECRET
openssl rand -hex 16     # use for MONGO_INITDB_ROOT_PASSWORD and MONGO_APP_PASSWORD (one each)
nano .env                # set those, plus OWNER_PASSWORD (single-quote it if it contains $)
docker compose up -d --build
docker compose ps        # mongo + backend healthy, web on 127.0.0.1:8080
curl -s http://127.0.0.1:8080/api/health
```

On the first start of an empty volume, `deploy/mongo-init.js` creates the app user (readWrite on
`MONGO_DB` only). If you change those credentials later, change them in Mongo too, or start with a fresh
volume (`docker compose down -v` **deletes all data**).

Host nginx + certificate:

```sh
sudo cp deploy/nginx-host.conf.example /etc/nginx/sites-available/trips.example.com   # edit the domain
sudo ln -s /etc/nginx/sites-available/trips.example.com /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d trips.example.com
```

Build ARM images on another machine (optional):

```sh
docker buildx build --platform linux/arm64 -t the-good-trip-backend ./backend
docker buildx build --platform linux/arm64 -t the-good-trip-web ./frontend
```

Update: `git pull && docker compose up -d --build`. The service worker picks up the new version on
the next visit (`index.html`, `sw.js` and the manifest are served with `no-cache`).

### Database backups

Your synced checklists, notes and expenses live in Mongo, so back it up:

```sh
./deploy/backup-mongo.sh            # writes backups/tgt-YYYY-MM-DD-HHMM.archive.gz, keeps the newest 30
# cron, daily at 03:15:
15 3 * * * cd /opt/the-good-trip && ./deploy/backup-mongo.sh >> backups/backup.log 2>&1
```

The restore command is in the script's header. The in-app **Backup → Download JSON backup** is a second, per-device safety net.

---

## Decisions and notes

- **Status line wording**: "Saved in this browser." became "Saved on this device · …", as the spec asked. The remaining legacy sentences are unchanged.
- **Sync conflict check**: the server compares `updatedAt` timestamps (an older write is refused). A `baseUpdatedAt` handshake and `?force` were dropped to keep things simple.
- **CSRF**: there's no Origin check. The session cookie is `SameSite=Lax`, so browsers don't attach it to cross-site PUT/POST requests.
- **v1 backups** are accepted only on the `kashi-yatra` trip, because their day numbers mean December 2026. Unknown legacy checkmark keys are dropped.
- **Dropped from the original brief**: the conflict dialog, retry/backoff, bcrypt and hash script, JWT, pino, mongodb-memory-server and component tests. All per the "keep it simple" directive.
- `trips` has a unique index on `slug`. `tripStates` has a unique index on `(ownerId, tripSlug)`. `ownerId` is always `"owner"` for now.
