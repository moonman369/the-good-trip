# Deploy the backend on Oracle Cloud (GitHub Actions + Docker + MongoDB Atlas)

Every push to `main` that touches `backend/` runs `.github/workflows/deploy-backend.yml`. It tests the backend, builds the
image (amd64 + arm64), pushes it to GHCR, then SSHes into the VM. There it copies `docker-compose.yml` into the deploy
directory and runs `docker compose pull && docker compose up -d`. The VM never builds and needs no clone of the repo.
Its only file of your own is `.env`.

Result: `https://api.example.com` → host nginx (TLS) → `127.0.0.1:8002` → the backend container (port 4000 inside) → Atlas.
Replace `api.example.com` with your own subdomain throughout.

## 1. VM and network (once)
1. Create an Ubuntu VM (Ampere A1 / ARM64 is fine). Note its public IP.
2. VCN → Security List: add ingress rules for TCP **80** and **443** from `0.0.0.0/0`.
3. Open the same ports in the VM's iptables (Oracle's Ubuntu images block them):
   ```sh
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
4. DNS: add an **A record** `api.example.com` → the VM's public IP.
5. Atlas → **Network Access**: add the VM's public IP.

## 2. Install Docker, nginx and certbot (once)
```sh
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker      # the deploy user must run docker without sudo
sudo apt-get update && sudo apt-get install -y nginx certbot python3-certbot-nginx
```

## 3. Deploy directory and `.env` (once)
```sh
mkdir -p ~/the-good-trip && cd ~/the-good-trip
nano .env                     # paste backend/.env.example from the repo, then fill it in
chmod 600 .env
openssl rand -hex 32          # use as JWT_SECRET
```
Set these values, without quotes and without `$`:
- `MONGO_URL` = your Atlas URL (password URL-encoded)
- `OWNER_USERNAME`, `OWNER_PASSWORD`, `JWT_SECRET`
- `CORS_ORIGIN` = your Vercel URL, e.g. `https://your-app.vercel.app` (comma-separate it with any custom domain)
- `SEED_ON_START=true`. Leave `MONGO_DNS_SERVERS` empty.

`NODE_ENV` and `PORT` are set by `docker-compose.yml`.

## 4. SSH key for GitHub Actions (once)
On your own machine:
```sh
ssh-keygen -t ed25519 -f tgt-deploy -N "" -C "github-actions-deploy"
ssh-copy-id -i tgt-deploy.pub <user>@<vm-ip>     # or append tgt-deploy.pub to ~/.ssh/authorized_keys on the VM
```

## 5. GitHub repository secrets (once)
Go to Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Value |
|---|---|
| `VM_HOST` | VM public IP (or hostname) |
| `VM_USER` | SSH user, e.g. `ubuntu` |
| `VM_SSH_KEY` | the full contents of the private key file `tgt-deploy` |
| `VM_APP_DIR` | deploy directory, e.g. `the-good-trip` (relative = under the user's home) |

The GHCR login uses the workflow's built-in `GITHUB_TOKEN`, so no registry secret is needed. Then delete the local
`tgt-deploy` key files.

## 6. First deploy
Push to `main`, or go to GitHub → **Actions → Deploy backend to Oracle VM → Run workflow**. The deploy step waits for the
container to report healthy (API up and Atlas reachable) and fails otherwise. On the VM:
```sh
cd ~/the-good-trip
docker compose logs backend                 # "connected to MongoDB", "seed: …", "API listening on :4000"
curl -s http://127.0.0.1:8002/api/health    # {"status":"ok","mongo":"up"}
```

## 7. nginx + HTTPS (once)
Create `/etc/nginx/sites-available/api.example.com`:
```nginx
server {
  listen 80;
  server_name api.example.com;
  client_max_body_size 300k;
  location / {
    proxy_pass http://127.0.0.1:8002;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
```sh
sudo ln -s /etc/nginx/sites-available/api.example.com /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.example.com     # adds HTTPS and the redirect; renews automatically
curl -s https://api.example.com/api/health
curl -s -o /dev/null -w "%{http_code}\n" https://api.example.com/api/trips   # 401 = protected, as expected
```

## Day to day
- **Code or seed changes:** push to `main` and the workflow redeploys.
- **Changing `.env`** (for example `CORS_ORIGIN`): `cd ~/the-good-trip && docker compose up -d --force-recreate`.
- **Roll back:** `BACKEND_IMAGE=ghcr.io/moonman369/the-good-trip-backend:sha-<commit> docker compose up -d`.
- **Backups:** your data is in Atlas. Turn on Atlas backups, or use `mongodump --uri "<MONGO_URL>"`.
