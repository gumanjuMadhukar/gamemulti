# Empire Rule — by madhukargumanju

Multi-mode 3D tactical web gaming & monetization platform (PUBG Battle Royale, CS:GO Bomb/Arena, Vice City Open-World, and Street & Circuit Race) built with React Three Fiber, Rapier3D WASM, Node.js WebSocket multiplayer, IndexedDB DLC streaming, and a PHP 8.2 / MySQL backend for WHM/cPanel.

## Local Development & Production

```bash
npm install
npm run build
npm run local   # Everything, with real accounts and the admin panel: http://127.0.0.1:4173
npm start       # Game and multiplayer server only, without accounts
```

With `npm run local`, the first account you create in the game becomes the admin; the panel is at http://127.0.0.1:4173/admin. It needs PHP 8.2 or newer, and MariaDB unpacked in `.local/mariadb` (from [mariadb.org](https://mariadb.org/download/)). To make another account an admin: `npm run local:admin -- someone@example.com`.

**Admins: read [docs/ADMIN-GUIDE.md](docs/ADMIN-GUIDE.md)** for signing in, every admin page, and putting online play on the live site.

## Phone app

The phone app is the same game with its files inside the app. It signs in on the website and plays on the same game server, so app and browser players meet in the same rooms.

**Android, without installing anything:** on GitHub, open **Actions → Build Android app → Run workflow**. The page of the finished run offers `empire-rule-test.apk`. The `VITE_WS_URL` variable must hold a permanent `wss://` address first, because the app keeps it.

- Test builds are signed differently each time, so remove the old one before installing the next.
- For builds that update in place, and for Google Play, make a key once (`keytool -genkeypair -v -keystore release.jks -alias empire -keyalg RSA -keysize 4096 -validity 10000`) and add the secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`. Keep a copy of the key: without it, the app can never be updated.

**Android, on your own computer:** needs [Android Studio](https://developer.android.com/studio). Set `VITE_WS_URL`, run `npm run app`, then open the `android` folder in Android Studio and press Run. Run `npm run app` again after every change to the game.

**Playing on a server at home:** in the test app, tap **Server** on the sign-in screen and type the computer's address, for example `192.168.1.20:4173`. Store builds only accept `https` addresses.

**iPhone:** open the website in Safari and choose Share → Add to Home Screen; it then starts full screen. A real iPhone app needs a Mac with Xcode: `npm install -D @capacitor/ios@8`, `npx cap add ios`, `npm run app`.

Shop purchases open the website in the phone's browser. Google Play and the App Store have their own rules for selling digital items, so read those before publishing there.

## Many players

### Rooms and squads

ROOMS in the lobby lists every open room, with search by room, player, code or invite link, quick join, and a form for a room of your own. Private rooms are not listed and need the code or link (`/?room=CODE`).

The host's START begins Team deathmatch, Arcade or online Classic for the whole room. In the Arena everyone shares one match: the same opponents, bots, score and clock, and people can join while it runs. Ranked is played alone. In the city, people of a room see each other when they are in the same city; the squad panel has room chat, "Go to" and "Call everyone here".

`shared/arenaMatch.mjs` keeps the teams, score and time. One player's computer moves the bots, and another takes over if it leaves. Each computer reports its own hits, so the server limits obvious nonsense but this is not protection against cheating.

One Node process runs every room by default. On a machine with several processor cores, `EMPIRE_WORKERS=auto npm start` (or a number instead of `auto`) spreads the rooms over that many processes; everybody in one room is always in the same process. In PowerShell: `$env:EMPIRE_WORKERS='auto'; npm start`. `server.mjs` needs the `shared/` folder next to it.

With more than one process, players need the current build of the game, so run `npm run build` and have them reload.

To see what a machine can take, point the load test at a server you run yourself: `node scripts/loadtest.mjs ws://127.0.0.1:4173 100 12 15` (100 rooms of 12 players for 15 seconds).

One machine carries thousands of players. More than that needs several machines, with a load balancer that always sends the same `?room=` code to the same machine. That part is not included.

## Classic matches

40 players, real or bots, drop over 3 × 3 km of Bhaktapur for up to 15 minutes: solo, duo or squad, four bot levels, loot, armour, backpacks, revives, recall towers and airdrops. The rules are in `shared/royale.mjs`, which the server and offline play both use. The battlefield is `public/maps/royale/bhaktapur.json`; rebuild it from the valley map with `node scripts/royale/build.mjs`.

## Kathmandu Valley map

The city is built from OpenStreetMap: about 433,000 buildings, 6,900 km of streets, paths and rivers, and 800 named places, from Thankot to beyond Bhaktapur. The finished map is in `public/maps/valley/` (about 13 MB, in 1.6 km squares that load as you ride), so nothing needs to be built to run or deploy the game.

To refresh it from newer map data (takes about 20 seconds):

```bash
curl -LO https://download.geofabrik.de/asia/nepal/nepal-latest.osm.pbf
node --max-old-space-size=6000 scripts/valley/build.mjs nepal-latest.osm.pbf <folder with elevation tiles>
```

- **Real:** position and outline of every building, streets, rivers, parks, temples, fuel stations, place names, and the hills and Himalaya on the horizon.
- **Ground height:** real, from elevation data on a 25 m grid (`public/maps/valley/ground.tile`, made by `scripts/valley/terrain.mjs`), levelled at the hand-built squares. It is added while drawing and pushes on the motorcycle and cars; collisions, traffic and multiplayer still work on a flat plane. Classic and Arena matches are flat.
- **Shops around Taumadhi:** 45 real places with their mapped names (`src/data/taumadhiPlaces.ts`, made by `scripts/valley/taumadhi-places.mjs`). What they sell and the prices are made up to fit the kind of shop.
- **Estimated:** most building heights (OpenStreetMap rarely records them), wall colours, other shop signs and details.
- **Modelled by hand:** 18 landmark sites, including Boudhanath, Swayambhunath, Pashupatinath, Nyatapola and Dharahara. Their sites are listed in `scripts/valley/landmark-sites.mjs` and their shapes in `src/world/monuments.ts`.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The files in `public/maps/valley/` are derived from it and carry the same licence, and the credit must stay visible in the game. Elevation: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM and others).

## Sound

Engines, horns, animals, temples, kitchens and street sounds are made in the browser (`src/audio`). Speech is recorded: 1,129 Nepali lines in 44 voices in `public/assets/voices`, made by `scripts/voices` with [Piper](https://github.com/OHF-Voice/piper1-gpl). The voices are computer-made, from two models in [piper-voices](https://huggingface.co/rhasspy/piper-voices): `ne_NP-google` ([OpenSLR 43](http://www.openslr.org/43/), © Google, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) and `ne_NP-chitwan` (CC0), changed in pitch and size. The recordings carry the same CC BY-SA 4.0 licence. Lines that are not recorded use the browser's own voice.

## Art credits

- **People, animals and motion capture:** [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT licence. The licence text in `public/assets/people/LICENSE.txt` must stay with the files.
- **Roof tiles, brick, plaster, timber, paving, leaves, bark, battle-map surfaces, elephant and lion:** [Poly Haven](https://polyhaven.com/license), CC0 (no credit required).

## CI/CD Deployment to cPanel (`madhukargumanju.com.np`)

Full server setup, step by step: [docs/DEPLOY-CPANEL.md](docs/DEPLOY-CPANEL.md).

Every push to `develop` automatically builds `dist/` and deploys to cPanel via `.github/workflows/deploy-cpanel.yml`.

The workflow fails if cPanel rejects the package or the site still serves the previous build.

In GitHub (`Settings → Secrets and variables → Actions`) set:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `CPANEL_API_TOKEN` | cPanel → Security → Manage API Tokens |
| Variable | `VITE_WS_URL` | Permanent `wss://` address of the multiplayer server |

On the server, create an empty MySQL database in cPanel and then `api/config.local.php` (never committed, never overwritten by a deploy). The tables are created and upgraded automatically.

```php
<?php
putenv('EMPIRE_DB_NAME=emperor_empirerule');
putenv('EMPIRE_DB_USER=emperor_empirerule');
putenv('EMPIRE_DB_PASS=your-database-password');
putenv('EMPIRE_APP_KEY=a-long-random-string'); // encrypts the keys saved in the admin panel; keep a copy
```

## Admin panel (`/admin`)

Full guide: [docs/ADMIN-GUIDE.md](docs/ADMIN-GUIDE.md). In short, for the live site:

1. Register a normal account in the game.
2. In phpMyAdmin, run `UPDATE users SET role = 'admin' WHERE email = 'you@example.com';`
3. Sign in at `/admin` and fill in **Connections**: eSewa, Khalti, Stripe, bank transfer, cPanel, GitHub and the multiplayer server.
4. Add the cron job shown there. It credits players who paid but closed the page too early.

Moderators can look up players, suspend them for a time and manage live rooms. Payments, balances, roles, modes, deploys and connections need an admin. Every change is recorded in the activity log.

To work on accounts or the panel locally, point `api/config.local.php` at a local MySQL and run:

```bash
php -S 127.0.0.1:8081 -t public
PHP_API=http://127.0.0.1:8081 npm run dev     # PowerShell: $env:PHP_API='http://127.0.0.1:8081'; npm run dev
```

The multiplayer server is not part of the automatic deploy. After changing `server.mjs` or anything in `shared/`, update it on the server and restart the service ([docs/DEPLOY-CPANEL.md](docs/DEPLOY-CPANEL.md), step 4). Set `EMPIRE_WS_ADMIN_KEY` in its environment to let the panel show live rooms.

> **Note:** cPanel hosts the website and PHP API. Run `server.mjs` as a system service behind a WebSocket proxy, not through cPanel's Node.js app page.
