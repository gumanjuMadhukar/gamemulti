# Empire Rule — by madhukargumanju

Multi-mode 3D tactical web gaming & monetization platform (PUBG Battle Royale, CS:GO Bomb/Arena, Vice City Open-World, and Street & Circuit Race) built with React Three Fiber, Rapier3D WASM, Node.js WebSocket multiplayer, IndexedDB DLC streaming, and a PHP 8.2 / MySQL backend for WHM/cPanel.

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
