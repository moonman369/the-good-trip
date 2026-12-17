# Deploy the frontend on Vercel

Do this after the backend is live at `https://api.thegoodtrip.moonman.in` (see `deploy-backend-oracle.md`).
`frontend/vercel.json` already sets the build (`vite build` → `dist`), the SPA fallback and the cache headers.

## Steps
1. Push the repo to GitHub, GitLab or Bitbucket.
2. Vercel → **Add New… → Project** → import the repo.
3. **Root Directory:** this is a monorepo, so click **Edit** next to Root Directory and pick the `frontend` folder
   (`./frontend`). Vercel then installs, builds and reads `vercel.json` from there. Leave Framework (Vite) and the
   build settings as detected. Later you can change it under **Settings → Build and Deployment → Root Directory**.
4. **Environment Variables:** add `VITE_API_URL` = `https://api.thegoodtrip.moonman.in` (no trailing slash) for Production
   (and Preview if you use it).
5. **Deploy**. Note the URL, e.g. `https://your-app.vercel.app`.
6. On the Oracle VM, put that exact URL in `CORS_ORIGIN` in the deploy directory's `.env`, then restart the backend:
   ```sh
   cd ~/the-good-trip && docker compose up -d --force-recreate
   ```
7. Open the site → **Sign in** → My trips → Kashi Yatra. Open the trip once while online, so it works offline afterwards.

## Custom domain (optional)
1. Vercel → Project → **Settings → Domains** → add `trips.example.com` and create the DNS record Vercel shows you.
2. Add it to the backend: `CORS_ORIGIN=https://your-app.vercel.app,https://trips.example.com`, then restart (step 6).

## Notes
- Optional, to skip frontend builds when only the backend changed: Vercel → **Settings → Build and Deployment →
  Ignored Build Step** → set a custom command: `git diff --quiet HEAD^ HEAD -- .`. That command checks
  only `frontend/`, because it runs inside the Root Directory.
- `VITE_API_URL` is baked in at build time. After changing it, **Redeploy** in Vercel.
- Preview deployments get their own URLs. Add one to `CORS_ORIGIN` if you want it to talk to the API.
- "Failed to fetch" or a CORS error in the browser console means `CORS_ORIGIN` doesn't exactly match the site's origin
  (`https://`, no trailing slash), or the API isn't reachable over HTTPS.
