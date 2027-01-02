# Empire Rule: admin guide

How to sign in, what every admin page does, and what to do when something goes wrong.

## Where to sign in

| | Game | Admin panel |
| --- | --- | --- |
| On your own computer | http://127.0.0.1:4173 | http://127.0.0.1:4173/admin |
| Live site | https://game.madhukargumanju.com.np | https://game.madhukargumanju.com.np/admin |

The admin panel uses the same email and password as the game. There is no built-in or default admin password. An account becomes an admin when its role is changed, as described below.

The two places have separate databases. An account made on your computer does not exist on the live site.

## First admin on your own computer

1. Build the game once, and again after changing its code: `npm run build`
2. Start everything with real accounts: `npm run local`
3. Open http://127.0.0.1:4173, choose to create an account, and register with your email and a password.
4. **The first account becomes the admin.** Open http://127.0.0.1:4173/admin.

To make another existing account an admin: `npm run local:admin -- someone@example.com`

Press Ctrl+C in that window to stop. Accounts are kept in the `.local` folder. Deleting that folder erases every local account.

`npm start` runs only the game, without accounts. That is when the sign-in screen says the PHP backend cannot be reached.

## First admin on the live site

1. Register a normal account in the live game.
2. In cPanel, open phpMyAdmin, choose the game's database, open **SQL** and run this with your own email:

   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
   ```

3. Sign in at https://game.madhukargumanju.com.np/admin.

After that, make other people admins or moderators from the **Players** page.

## Admins and moderators

| | Moderator | Admin |
| --- | --- | --- |
| See visits, players, store, modes, rooms, server status | Yes, with emails partly hidden | Yes |
| Suspend a player for a time, lift a suspension, sign a player out | Yes, players only | Yes |
| Remove a player from a live room | Yes | Yes |
| Ban permanently | No | Yes |
| Balances, items, passwords, roles, deleting accounts | No | Yes |
| Payments, store changes, modes, deploys, backups, connections | No | Yes |
| Message players or close a room | No | Yes |
| Activity log | No | Yes |

Nobody can change their own role or suspend themselves, so at least one admin always remains.

## The pages

### Overview

Who is online now, and visits, new accounts, matches, average visit and top-ups over 7, 30 or 90 days. The list at the top shows what needs you: bank transfers to approve, new game errors, and modes that are closed.

### Players

Search, filter and sort, then open a player to see their balance, items, matches, payments and sign-ins.

| Button | What it does |
| --- | --- |
| Suspend | For a number of hours, or permanently. The player is signed out and sees your reason. |
| Lift suspension | Lets them play again at once. |
| Sign out | Ends every session of that player. |
| Change balance | Adds or removes UC, BP and rank points. A reason is required and is kept with the payment records. |
| Give item | Adds a store item for free. |
| Change role | Player, moderator or admin. They must sign in again. |
| Reset password | Shows a temporary password **once**. Send it to the player privately. |
| Delete | You must type the username. If the player ever paid, the account is made anonymous instead, because payment records have to be kept. |

### Payments

Every top-up, with filters and **Export CSV**.

- **Approve / Reject:** only for bank or QR transfers. Check that the money is in your account before approving.
- **Check pending:** asks eSewa, Khalti and Stripe again about unfinished payments. These cannot be approved by hand.
- **Refund:** takes the UC back and marks the payment as refunded. **It does not send any money.** Return that yourself in eSewa, Khalti, Stripe or your bank.
- **UC packs:** change prices in NPR and USD, bonus UC, order, and whether a pack is on sale.

### Store

Add or edit items: name, description, category, rarity, price in BP or UC, discount, colours, and whether it is on sale. Taking an item off sale does not remove it from players who own it.

### Modes and deploys

- **Game modes:** set a mode to live, beta, maintenance or switched off, show a banner, and multiply XP or BP for events. Players notice within a minute, and a match in progress can finish. Classic matches follow the same entry as the PUBG battle modes.
- **Whole game:** the same for everything at once. **Require the newest version** makes players on an old version reload.
- **Deploys:** what is live now, and past versions. **Deploy newest** publishes the latest code from the `develop` branch. **Go back to this** restores an older version; the database stays as it is, and the next push to `develop` publishes the newest code again.

### Live rooms

Rooms and players connected right now, with the server's delay, memory and running time. Send a message to one room or to everyone, close a room, or remove a player. Players in Classic matches are included in the numbers.

### Server

- State of PHP, the database, the multiplayer server, the HTTPS certificate, the scheduled job and cPanel.
- **Back up:** asks cPanel for a full backup in your home directory. It can take a lot of disk space.
- **Clean up:** removes expired sign-ins, visit records older than 180 days and game errors older than 60 days. Accounts and payments are not touched.
- **Errors in players' browsers:** mark each one as solved when it is fixed.
- **Server error log:** the newest lines from PHP or the site.

### Activity log

Who changed what, and when. Keys and passwords are never written to it.

### Connections

Each group is saved on its own. Saved keys are encrypted and never shown again in full.

| Connection | What you need |
| --- | --- |
| Website | The address of the game. Payment services send players back to it. |
| eSewa | Product code and secret key for ePay v2. |
| Khalti | Secret key from admin.khalti.com. The test key is at develop-admin.khalti.com. |
| Cards (Stripe) | Secret key and webhook signing secret. Stripe does not accept businesses from every country; check yours first. |
| Bank or QR transfer | The instructions players should see: account name, number and bank. |
| cPanel | Address, username and an API token (cPanel, Security, Manage API Tokens). |
| GitHub deploys | Repository, and a fine-grained token for it with Actions set to read and write. |
| Multiplayer server | Its `https://` address and the same key as `EMPIRE_WS_ADMIN_KEY` on that server. On your own computer, `npm run local` prints the key, and the address is http://127.0.0.1:4173. |

Start eSewa, Khalti and Stripe in **test** mode, make one top-up, then switch to live.

Also add the **scheduled job** shown at the bottom of the page to cPanel's Cron Jobs, every 10 minutes. It credits players who paid but closed the page too early.

## Online play on the live site

cPanel's automatic deploy publishes the website and the accounts, **not** the multiplayer server. For real players to meet each other, in Classic or any other mode:

1. Upload `server.mjs`, `package.json`, and the folders `shared` and `dist` to one folder on the server, outside the public website.
2. In cPanel, open **Setup Node.js App**, create an app with `server.mjs` as its startup file, and run NPM install.
3. Add the environment variable `EMPIRE_WS_ADMIN_KEY` with 16 or more random characters, and start the app. Your hosting plan must allow WebSockets; ask the host if you are unsure.
4. In GitHub, under Settings, Secrets and variables, Actions, set the variable `VITE_WS_URL` to the app's address, starting with `wss://`, and deploy again.
5. Enter the address and key under **Connections**, **Multiplayer server**.

Until then, live players can play Classic offline with bots.

After every change to `server.mjs` or `shared`, upload them again and restart the app.

## When something goes wrong

| What you see | What to do |
| --- | --- |
| "PHP API backend not reachable" on your computer | You started `npm start`. Stop it and use `npm run local`. |
| `npm run local` says a port is in use | Another window is still running the game. Close it first. |
| "This account has no admin access" | The role is still player. Follow "First admin" above, then sign in again. |
| "Database unavailable" on the live site | Check the name, user and password in `api/config.local.php`. |
| "Keys cannot be saved yet" | Add `putenv('EMPIRE_APP_KEY=…');` with a long random text to `api/config.local.php`. Keep a copy: without it the saved keys cannot be read. |
| Live rooms: "not connected" or "rejected the key" | The key under Connections must be the same as `EMPIRE_WS_ADMIN_KEY` on the server. |
| A player paid but got no UC | Payments, find the top-up, then **Check pending**. For a bank transfer, approve it. |
| A deploy broke the site | Modes and deploys, then **Go back to this** on the last good version. |
| You forgot your own password | Another admin can reset it. On the live site, without another admin, register a second account and make it an admin in phpMyAdmin. |
