# Evaluation (before the JWT / landing-page change)

Run on 2026-12-17: local dev Mongo, `npm run seed`, backend on :4100, the Docker stack on :8080, and both test suites.
Backend tests 4/4, frontend 24/24, `tsc` clean in both.

## What existed and worked
- API: `/api/health`, `/api/trips`, `/api/trips/:slug`, `/api/trips/:slug/state` (GET/PUT), `/api/auth/login|logout|me`.
  The seed is idempotent (`inserted`, then `unchanged`). Indexes on `trips.slug` and `tripStates(ownerId, tripSlug)`.
- SPA: Home, Login, the trip page (Itinerary / Expenses / Backup), 404. Legacy parity checked in the browser (53/53),
  editable spots, v1+v2 backup import, PWA offline reload. Docker: only `127.0.0.1:8080` published; the backup script works.
- Missing compared with the first prompt (dropped by the "keep it simple" directive): conflict dialog, retry/backoff,
  `?force`, bcrypt, pino, component tests, Lighthouse. `MONGO_DNS_SERVERS` / `MONGO_TIMEOUT_MS` were undocumented.

## Bugs and rough edges observed
1. Trip data was public: `curl /api/trips` and `/api/trips/kashi-yatra` returned 200 with no session.
2. `backend/.env` was a copy of the root `.env.example`, so dev ran with `NODE_ENV=production` and got `Secure` cookies over
   http (seen in `Set-Cookie`). Fine on localhost in Chromium, but would break a LAN phone test. The root `.env` had
   `MONGO_URL==mongodb+srv…` (doubled `=`), so the Docker backend failed with "Invalid scheme".
3. `POST /api/auth/logout` returned 200 without a session.
4. Vite 8 allows one dev server per project. A second `npm run dev` fails with "Found another Vite dev process".
5. Found during this work: the login limit counted *successful* sign-ins, so repeated device sign-ins hit 429.
   Now only failures count.

## How it behaved
- **Auth**: password only, timing-safe compare, signed `tgt_session` cookie for 30 days. `/auth/me` drove the UI (cached for offline).
- **Sync**: saved locally first. When signed in, a debounced PUT after 1.5 s, a GET on open, 409 if the stored copy is
  newer, and `confirm` only when there are unsynced changes. Signed out = fully local ("Sign in to sync").
- **Restore**: strict parse and a confirm, then the *local* state was replaced. The DB only changed later through the PUT,
  and only when signed in. No password was asked for.

## Code that conflicted with the new requirements
Cookie session (`cookie-parser`, `SESSION_SECRET`), `/auth/me`, `/auth/logout`, the password-only login, public trip routes,
the signed-out local-only mode (auth store, "Sign in to sync", public Home), and local-first restore.
(`OWNER_PASSWORD_HASH`, bcrypt and the Origin check had already been removed.)

## Change plan (as followed)
1. Commit the user's staged `db.ts` DNS override unchanged.
2. Config: `OWNER_USERNAME`, `OWNER_PASSWORD`, `JWT_SECRET` (32+ chars, else refuse to start). The seed needs only Mongo settings.
3. `POST /api/auth/login {username, password}` → `{token}` (HS256, 30 days), rate limited. Remove cookie, me and logout.
4. Bearer middleware on `/api/trips`. Only health and login are public.
5. `POST /api/trips/:slug/state/restore {password, state}`: rate limited, timing-safe password check (403), strict, overwrite.
6. Backend tests against the dev Mongo (throwaway DB): login, 401s, restore 403/200, PUT/409, seed.
7. `api.ts`: `tgt:token`, Bearer header, a 401 clears the token and goes to `/login`, offline never signs out.
8. Routes: landing `/`, `/login`, guarded `/trips` (+ Sign out) and `/trips/:slug/*`. Signed-out mode removed.
9. Restore: strict parse → confirm → password → server → then local. Offline changes nothing.
10. Frontend tests (guard, restore), env/compose/README, Docker rebuild, browser check.

## Outcome
- All 10 steps done. Tests: backend 12/12, frontend 29/29. Browser run on an isolated Docker stack: 35/35, covering
  landing → login → trips → Kashi, wrong password, 401 without a token, an expense seen on a 2nd profile, restore
  (wrong password = no change, right password = DB updated, offline = no change), offline trip use, sign out.
