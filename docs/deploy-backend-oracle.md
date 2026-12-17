# Deploy the backend on Oracle Cloud (GitHub Actions + Docker + MongoDB Atlas)

Every push to `main` that touches `backend/` runs `.github/workflows/deploy-backend.yml`. It tests the backend, builds the
image (amd64 + arm64), pushes it to GHCR, then SSHes into the VM. There it copies `docker-compose.yml` into the deploy
directory and runs `docker compose pull && docker compose up -d`. The VM never builds and needs no clone of the repo.
Its only file of your own is `.env`.

Result: `https://api.thegoodtrip.moonman.in` → host nginx (TLS) → `127.0.0.1:8002` → the backend container (port 4000 inside) → Atlas.

## 1. VM and network (once)
1. Create an Ubuntu VM (Ampere A1 / ARM64 is fine). Note its public IP.
2. VCN → Security List: add ingress rules for TCP **80** and **443** from `0.0.0.0/0`.
3. Open the same ports in the VM's iptables (Oracle's Ubuntu images block them):
   ```sh
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
4. DNS: add an **A record** `api.thegoodtrip.moonman.in` → the VM's public IP (details in 7.1).
5. Atlas → **Network Access**: add the VM's public IP.

## 2. Install Docker, nginx and certbot (once; skip whatever your VM already has)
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

## 7. nginx + HTTPS for `api.thegoodtrip.moonman.in` (once)
nginx on the VM already serves your other apps. This adds one more site file and leaves the others alone.

### 7.1 Check DNS and the backend
1. In the DNS settings for `moonman.in`, add an **A record**: name `api.thegoodtrip`, value = the VM's public IP.
   If the domain is on Cloudflare, set it to **DNS only** (grey cloud) so certbot can verify it.
2. On the VM, confirm both:
   ```sh
   dig +short api.thegoodtrip.moonman.in        # must print the VM's public IP (may take a few minutes)
   curl -s http://127.0.0.1:8002/api/health     # {"status":"ok","mongo":"up"}  (step 6 must have run)
   ```

### 7.2 Create the site file
See where your nginx keeps site files:
```sh
ls /etc/nginx/sites-enabled/ /etc/nginx/conf.d/
```
If your other apps are in `sites-enabled`, use `/etc/nginx/sites-available/api.thegoodtrip.moonman.in`, as below.
If they are in `conf.d`, use `/etc/nginx/conf.d/api.thegoodtrip.moonman.in.conf` instead, and skip the `ln -s` in 7.3.
```sh
sudo nano /etc/nginx/sites-available/api.thegoodtrip.moonman.in
```
Paste this. It is plain HTTP for now; certbot adds HTTPS in 7.4.
```nginx
server {
    listen 80;
    listen [::]:80;
    server_name api.thegoodtrip.moonman.in;

    access_log /var/log/nginx/api.thegoodtrip.access.log;
    error_log  /var/log/nginx/api.thegoodtrip.error.log;

    # The API accepts JSON bodies up to 256 KB (a full backup restore). Leave some headroom.
    client_max_body_size 1m;

    location / {
        # The backend container, published on loopback only (docker-compose.yml).
        proxy_pass http://127.0.0.1:8002;
        proxy_http_version 1.1;

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        # The login rate limit reads the client IP from this header (the app trusts one proxy hop).
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_connect_timeout 5s;
        proxy_read_timeout    30s;
    }
}
```
Save and exit: `Ctrl+O`, `Enter`, `Ctrl+X`.

### 7.3 Enable it and reload nginx
```sh
sudo ln -s /etc/nginx/sites-available/api.thegoodtrip.moonman.in /etc/nginx/sites-enabled/
sudo nginx -t                       # must say "syntax is ok" and "test is successful"
sudo systemctl reload nginx         # reload, not restart: the other sites stay up
curl -s http://api.thegoodtrip.moonman.in/api/health      # {"status":"ok","mongo":"up"}
```

### 7.4 Add HTTPS with certbot
```sh
sudo certbot --nginx -d api.thegoodtrip.moonman.in
```
- Enter an email and accept the terms the first time. If it asks, choose **redirect HTTP to HTTPS**.
- Certbot edits the same site file. It adds `listen 443 ssl`, the certificate paths, and a port-80 block that redirects.
- Renewal is automatic (a systemd timer). Check it with `sudo certbot renew --dry-run`.

### 7.5 Verify
```sh
curl -s https://api.thegoodtrip.moonman.in/api/health                                  # {"status":"ok","mongo":"up"}
curl -s -o /dev/null -w "%{http_code}\n" http://api.thegoodtrip.moonman.in/api/health  # 301 (redirect to https)
curl -s -o /dev/null -w "%{http_code}\n" https://api.thegoodtrip.moonman.in/api/trips  # 401 = protected, as expected
# CORS: must print your Vercel origin (the CORS_ORIGIN value in .env)
curl -s -i -X OPTIONS https://api.thegoodtrip.moonman.in/api/trips \
  -H "Origin: https://your-app.vercel.app" -H "Access-Control-Request-Method: GET" | grep -i access-control-allow-origin
```

### Troubleshooting
- **502 Bad Gateway:** the container isn't up or isn't on 8002. Run `cd ~/the-good-trip && docker compose ps`, then
  check `docker compose logs backend`.
- **413 Request Entity Too Large:** `client_max_body_size` is missing from this site's `server` block.
- **certbot fails the challenge:** DNS doesn't point at the VM yet, or port 80 is closed (step 1: VCN rule + iptables).
- **`nginx -t` warns "conflicting server name":** another site file already uses `api.thegoodtrip.moonman.in`. Remove the duplicate.
- **Logs:** `sudo tail -f /var/log/nginx/api.thegoodtrip.error.log`.

## Day to day
- **Code or seed changes:** push to `main` and the workflow redeploys.
- **Changing `.env`** (for example `CORS_ORIGIN`): `cd ~/the-good-trip && docker compose up -d --force-recreate`.
- **Roll back:** `BACKEND_IMAGE=ghcr.io/moonman369/the-good-trip-backend:sha-<commit> docker compose up -d`.
- **Backups:** your data is in Atlas. Turn on Atlas backups, or use `mongodump --uri "<MONGO_URL>"`.
