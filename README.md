# gamemulti — Yatra: Kathmandu Multiplayer

3D Kathmandu Durbar Square motorcycle & life simulation with React Three Fiber, Rapier physics, live OpenStreetMap roads & buildings, PUBG-style multiplayer rooms, shareable invite links, host user management, and proximity spatial chat.

## Local Development & Production

```bash
npm install
npm run build
npm start   # Serves dist/ + WebSocket multiplayer server at http://127.0.0.1:4173
```

## CI/CD Deployment to cPanel (`madhukargumanju.com.np`)

Every push to `develop` automatically builds `dist/` and deploys to cPanel via `.github/workflows/deploy-cpanel.yml`.

Add these **Repository Secrets** in GitHub (`Settings → Secrets and variables → Actions`):

| Secret | Value |
| --- | --- |
| `CPANEL_FTP_SERVER` | e.g. `ftp.madhukargumanju.com.np` (or your cPanel server IP/host) |
| `CPANEL_FTP_USERNAME` | Your cPanel FTP account username |
| `CPANEL_FTP_PASSWORD` | Your cPanel FTP account password |
| `CPANEL_FTP_DIR` | Target path on cPanel (e.g. `/public_html/` or `/public_html/game/`) |

> **Note:** cPanel static hosting serves the frontend `dist/` bundle. For live WebSocket multiplayer (`server.mjs`), run `node server.mjs` via cPanel **Setup Node.js App** (or a VPS/Render/Railway instance) and point WebSocket traffic to it.
