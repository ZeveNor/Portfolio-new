# Zevenor portfolio

```
apps/web/        the site (Vite). Source in src/, images in public/media/
deploy/Caddyfile serves the built site; /api and /ws are ready to point at a chat service
docker-compose.yml
```

## Run locally

```bash
cd apps/web
npm install
npm run dev
```

## Deploy

On the server, from the repo folder:

```bash
docker compose up -d --build
```

The site is served on `127.0.0.1:8400`, which the Cloudflare Tunnel routes to.

## Adding chat later

1. Create `apps/chat` with its own Dockerfile, listening on port 3000.
2. Uncomment the `chat` service in `docker-compose.yml`.
3. Uncomment the `/api` and `/ws` blocks in `deploy/Caddyfile`.
4. `docker compose up -d --build`
