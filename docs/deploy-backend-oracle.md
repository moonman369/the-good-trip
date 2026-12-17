# Deploy the backend on Oracle Cloud (Docker + MongoDB Atlas)

The result is `https://api.example.com`: host nginx (TLS) → `127.0.0.1:4000` → the backend container → Atlas.
Replace `api.example.com` with your own subdomain throughout.

## 1. VM and network
1. Create an Ubuntu VM (Ampere A1 / ARM64 is fine; the image is multi-arch). Note its public IP.
2. VCN → Security List: add ingress rules for TCP **80** and **443** from `0.0.0.0/0`.
3. Oracle's Ubuntu images also block these ports in iptables. Open them on the VM:
   ```sh
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
4. DNS: add an **A record** `api.example.com` → the VM's public IP.
5. Atlas → **Network Access**: add the VM's public IP.

## 2. Install Docker, nginx and certbot
```sh
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
sudo apt-get update && sudo apt-get install -y nginx certbot python3-certbot-nginx git
```

## 3. Configure
```sh
sudo git clone <repo-url> /opt/the-good-trip && sudo chown -R $USER /opt/the-good-trip
cd /opt/the-good-trip
cp backend/.env.example backend/.env
openssl rand -hex 32          # paste as JWT_SECRET
nano backend/.env
```
Set these values, without quotes:
- `NODE_ENV=production`
- `MONGO_URL` = your Atlas URL (password URL-encoded)
- `OWNER_USERNAME`, `OWNER_PASSWORD`, `JWT_SECRET`
- `CORS_ORIGIN` = your Vercel URL, e.g. `https://your-app.vercel.app` (comma-separate it with any custom domain)
- `SEED_ON_START=true`. Leave `MONGO_DNS_SERVERS` empty.

## 4. Build and run
```sh
docker build -t tgt-backend ./backend
docker run -d --name tgt-backend --restart unless-stopped \
  --env-file backend/.env -p 127.0.0.1:4000:4000 tgt-backend
docker logs tgt-backend                     # "connected to MongoDB", "seed: …", "API listening on :4000"
curl -s http://127.0.0.1:4000/api/health    # {"status":"ok","mongo":"up"}
```

## 5. nginx + HTTPS
Create `/etc/nginx/sites-available/api.example.com`:
```nginx
server {
  listen 80;
  server_name api.example.com;
  client_max_body_size 300k;
  location / {
    proxy_pass http://127.0.0.1:4000;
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

## Update or change settings
```sh
cd /opt/the-good-trip && git pull
docker build -t tgt-backend ./backend
docker rm -f tgt-backend
docker run -d --name tgt-backend --restart unless-stopped --env-file backend/.env -p 127.0.0.1:4000:4000 tgt-backend
```
Changing `backend/.env` (for example `CORS_ORIGIN`) only needs the last two commands.
Changing a trip's seed JSON only needs the rebuild, because `SEED_ON_START` reseeds on start.

**Backups:** your data is in Atlas. Turn on Atlas backups, or use `mongodump --uri "<MONGO_URL>"`.
