# Deploying on WHM/cPanel

Account `emperor`, site `game.madhukargumanju.com.np`, server `216.14.124.9`.

| Part | Runs on | Deployed by |
| --- | --- | --- |
| Website, `/admin` and PHP API | Apache + PHP, in `/home/emperor/game.madhukargumanju.com.np` | Automatically, on every push to `develop` |
| Accounts, shop, payments | MySQL | You create the database once. Tables create and upgrade themselves. |
| Multiplayer (`server.mjs`) | Node.js, as a system service | By hand (step 4) |

Steps marked **root** need WHM → Terminal, or SSH as root.

## 1. Automatic deploy (GitHub Actions)

`.github/workflows/deploy-cpanel.yml` builds the site, uploads it through the cPanel API on port 2083, extracts it, and checks that the new build is live.

In GitHub: **Settings → Secrets and variables → Actions**.

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `CPANEL_API_TOKEN` | cPanel → Security → Manage API Tokens, logged in as `emperor`. Not a WHM token. |
| Variable | `VITE_WS_URL` | `wss://play.madhukargumanju.com.np`. Set it only after step 4 works. |

The username, folder and address are written in the workflow file. Change them there if you move the site.

- **Deploy again or roll back:** Actions → Build & Deploy to cPanel → Run workflow. Leave the version empty for the newest, or enter an older commit id.
- **Push without deploying:** put `[skip ci]` in the commit message.
- A deploy replaces files but never deletes old ones. It does not touch `api/config.local.php`.

## 2. Website and PHP

1. **WHM → MultiPHP Manager:** set the domain to PHP 8.2 or newer.
2. **WHM → EasyApache 4:** the PHP version needs the extensions `curl`, `mbstring` and `pdo_mysql` (package `php-mysqlnd`).
3. **cPanel → SSL/TLS Status:** run AutoSSL for the domain.
4. **cPanel → Domains:** turn on **Force HTTPS Redirect** for the game's domain, so passwords are never sent over plain HTTP.

## 3. Database and first admin

1. **cPanel → MySQL Databases:** create the database `emperor_empirerule` and the user `emperor_empirerule` with a strong password. Add the user to the database with **All Privileges**.
2. **cPanel → Terminal:** run `openssl rand -hex 32` and keep the result. This is the app key. Store a copy somewhere safe: without it, saved payment keys cannot be read.
3. **cPanel → File Manager:** in `game.madhukargumanju.com.np/api/`, create `config.local.php`:

   ```php
   <?php
   putenv('EMPIRE_DB_NAME=emperor_empirerule');
   putenv('EMPIRE_DB_USER=emperor_empirerule');
   putenv('EMPIRE_DB_PASS=the-database-password');
   putenv('EMPIRE_APP_KEY=the-random-text-from-step-2');
   ```

   Set its permissions to `0600`. Never commit this file.
4. Open https://game.madhukargumanju.com.np/api/store.php. "Database unavailable" means the name, user or password is wrong. Any other answer means the database is connected.
5. Register a normal account in the game. In **phpMyAdmin**, select the database and run:

   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
   ```

6. Sign in at https://game.madhukargumanju.com.np/admin.
7. **cPanel → Cron Jobs**, every 10 minutes (`*/10 * * * *`). Use the path of your PHP version:

   ```
   /opt/cpanel/ea-php82/root/usr/bin/php /home/emperor/game.madhukargumanju.com.np/api/cron.php >/dev/null 2>&1
   ```

Payment gateways are set up in the admin panel under **Connections**; see [ADMIN-GUIDE.md](ADMIN-GUIDE.md).

## 4. Multiplayer server

Do not use cPanel's Application Manager or Setup Node.js App for this. They run Node through Passenger on Apache, and [Passenger advises against that for WebSockets](https://www.phusionpassenger.com/library/indepth/integration_modes.html). Run it as a service instead.

### 4a. Subdomain

1. **cPanel → Domains:** create `play.madhukargumanju.com.np`. If DNS is managed elsewhere, add an A record to `216.14.124.9`.
2. **cPanel → SSL/TLS Status:** run AutoSSL for it. `wss://` does not work without a valid certificate.

### 4b. Install the server (root)

Install `ea-nodejs22` in **WHM → EasyApache 4 → Customize → Additional Packages**, or with `dnf install ea-nodejs22`. Then:

```bash
su - emperor -s /bin/bash
export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH
git clone --depth 1 -b develop https://github.com/gumanjuMadhukar/gamemulti.git ~/empire-server
cd ~/empire-server && npm ci --omit=dev
exit
```

Create the key file. Keep the printed key for step 4e:

```bash
( umask 077; echo "EMPIRE_WS_ADMIN_KEY=$(openssl rand -hex 24)" > /etc/empire-server.env )
cat /etc/empire-server.env
```

Create `/etc/systemd/system/empire-server.service`:

```ini
[Unit]
Description=Empire Rule multiplayer server
After=network.target

[Service]
User=emperor
WorkingDirectory=/home/emperor/empire-server
Environment=PORT=4173
EnvironmentFile=/etc/empire-server.env
ExecStart=/opt/cpanel/ea-nodejs22/bin/node server.mjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Start it and check that it answers:

```bash
systemctl daemon-reload
systemctl enable --now empire-server
curl http://127.0.0.1:4173/api/health
```

Leave port 4173 closed in the firewall. Players connect through port 443.

### 4c. Connect the subdomain (root)

Run `rpm -q ea-nginx` to see which web server faces the internet, then follow **one** of these.

**If ea-nginx is installed**, create `/etc/nginx/conf.d/users/emperor/play.madhukargumanju.com.np/empire.conf` (make the folder if needed):

```nginx
location ~ ^/(ws|royale)$ {
    proxy_pass http://127.0.0.1:4173;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
}
location ^~ /api/ {
    proxy_pass http://127.0.0.1:4173;
    proxy_set_header Host $host;
}
```

```bash
nginx -t && systemctl reload nginx
```

**If it is not installed**, make sure `mod_proxy`, `mod_proxy_http` and `mod_proxy_wstunnel` are enabled in EasyApache 4. Create `/etc/apache2/conf.d/userdata/ssl/2_4/emperor/play.madhukargumanju.com.np/empire.conf`:

```apache
ProxyTimeout 3600
ProxyPass /ws ws://127.0.0.1:4173/ws
ProxyPass /royale ws://127.0.0.1:4173/royale
ProxyPass /api/ http://127.0.0.1:4173/api/
```

```bash
/usr/local/cpanel/scripts/rebuildhttpdconf && apachectl configtest && /usr/local/cpanel/scripts/restartsrv_httpd
```

### 4d. Test from outside

```bash
curl https://play.madhukargumanju.com.np/api/health
curl -i --http1.1 -m 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  https://play.madhukargumanju.com.np/royale
```

The first must show `"ok":true`, and the second `101 Switching Protocols`. The second then times out, which is normal.

### 4e. Point the game at it

1. In GitHub, set the variable `VITE_WS_URL` to `wss://play.madhukargumanju.com.np`.
2. Run the deploy workflow again. The address is built into the site, so it changes only with a new build.
3. In `/admin` → **Connections** → **Multiplayer server**, enter `https://play.madhukargumanju.com.np` and the key from 4b.

### Updating it later (root)

Needed after every change to `server.mjs` or `shared/`. Restarting disconnects anyone playing.

```bash
su - emperor -s /bin/bash -c 'export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH; cd ~/empire-server && git pull --ff-only && npm ci --omit=dev'
systemctl restart empire-server
```

## When something goes wrong

| What you see | What to do |
| --- | --- |
| "cPanel rejected the upload" in Actions | Read the reply above it. Usually the token expired, the disk quota is full, or the package (about 60 MB) is over **WHM → Tweak Settings → Max HTTP submission size**. |
| The upload step cannot connect | The firewall blocks GitHub on port 2083. |
| "The site is still serving an older build" | Check the domain's document root, then clear the cache in **WHM → NGINX Manager**. |
| "Database connection failed" | Check `api/config.local.php` and that the user was added to the database. |
| Website works, no online players | `systemctl status empire-server`, `journalctl -u empire-server -n 50`, then repeat 4d. |
| `/api/health` works but the socket test is not `101` | The proxy rules from 4c are missing or went to the wrong web server. |
