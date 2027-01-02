// Runs the whole game on this computer with real accounts: database, PHP sign-in service and game server.
//   npm run local                      start everything (build first with: npm run build)
//   npm run local:admin -- you@mail    make an existing account an admin
// Everything it stores is in .local/, which git ignores. Delete that folder to start from nothing.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), local = join(root, '.local'), data = join(local, 'data'), win = process.platform === 'win32', exe = win ? '.exe' : '';
const DB = 3307, PHP = 8081, GAME = Number(process.env.PORT || 4173);
const stop = (text) => { console.error(`\n${text}\n`); process.exit(1); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const busy = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); ok(true); }); s.once('error', () => ok(false)); });
mkdirSync(local, { recursive: true });

// ---- Programs
const maria = [process.env.MARIADB_HOME, join(local, 'mariadb')].find((d) => d && existsSync(join(d, 'bin', `mariadbd${exe}`)));
if (!maria) stop('MariaDB is missing. Download the ZIP for your system from https://mariadb.org/download/ and unpack it so that .local/mariadb/bin exists.');
const phps = [process.env.PHP_BIN, ...(win ? [join(homedir(), '.pvm', 'versions')].filter(existsSync).flatMap((d) => readdirSync(d).sort().reverse().map((v) => join(d, v, 'php.exe'))) : []), ...(win ? ['C:/xampp/php/php.exe', 'C:/php/php.exe'] : ['/usr/bin/php', '/usr/local/bin/php', '/opt/homebrew/bin/php'])].filter((p) => p && existsSync(p));
const ext = (php) => (win ? ['-d', `extension_dir=${join(dirname(php), 'ext')}`, ...['pdo_mysql', 'curl', 'openssl', 'mbstring'].flatMap((e) => ['-d', `extension=${e}`])] : []);
const php = phps.find((p) => { try { return execFileSync(p, [...ext(p), '-r', 'echo extension_loaded("pdo_mysql") && PHP_VERSION_ID >= 80200 ? "yes" : "no";'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).includes('yes'); } catch { return false; } });
if (!php) stop('PHP 8.2 or newer with MySQL support is missing. Install it, or set PHP_BIN to its full path.');

// ---- Passwords, made once
const secretFile = join(local, 'secrets.json');
if (!existsSync(secretFile)) writeFileSync(secretFile, JSON.stringify({ db: randomBytes(18).toString('hex'), app: randomBytes(24).toString('hex'), ws: randomBytes(18).toString('hex') }, null, 2), { mode: 0o600 });
const secret = JSON.parse(readFileSync(secretFile, 'utf8'));

// ---- Database
const children = [];
const bin = (n) => join(maria, 'bin', n + exe);
const sql = (q, db) => execFileSync(bin('mariadb'), ['--no-defaults', '-uroot', '-h127.0.0.1', `-P${DB}`, '-N', '-B', ...(db ? [db] : []), '-e', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ready = async () => { for (let i = 0; i < 80; i++) { try { sql('SELECT 1'); return true; } catch { await sleep(250); } } return false; };
const wasRunning = await busy(DB);
if (!wasRunning) {
  if (!existsSync(join(data, 'mysql', 'db.frm')) && !existsSync(join(data, 'mysql', 'global_priv.frm'))) {
    console.log('Creating the database…');
    mkdirSync(join(data, 'mysql'), { recursive: true });
    const share = (f) => readFileSync(join(maria, 'share', f), 'utf8');
    execFileSync(bin('mariadbd'), ['--no-defaults', '--bootstrap', `--datadir=${data}`], { input: 'USE mysql;\n' + ['mysql_system_tables.sql', 'mysql_system_tables_data.sql', 'mysql_performance_tables.sql'].map(share).join('\n'), stdio: ['pipe', 'ignore', 'pipe'], maxBuffer: 1e8 });
  }
  children.push(spawn(bin('mariadbd'), ['--no-defaults', `--datadir=${data}`, `--port=${DB}`, '--bind-address=127.0.0.1', '--innodb-buffer-pool-size=64M', '--sql-mode=STRICT_TRANS_TABLES,ONLY_FULL_GROUP_BY,NO_ZERO_DATE,NO_ZERO_IN_DATE'], { stdio: 'ignore' }));
}
if (!(await ready())) stop(`The database did not start. Is another program using port ${DB}?`);
sql(`CREATE DATABASE IF NOT EXISTS empire CHARACTER SET utf8mb4; ${['127.0.0.1', 'localhost'].map((h) => `CREATE USER IF NOT EXISTS 'empire'@'${h}' IDENTIFIED BY '${secret.db}'; GRANT ALL ON empire.* TO 'empire'@'${h}'`).join('; ')}`);

if (process.argv[2] === 'admin') {
  const mail = String(process.argv[3] || '').trim().toLowerCase();
  if (!/^[^\s'"\\]+@[^\s'"\\]+$/.test(mail)) stop('Write the email address of the account: npm run local:admin -- you@example.com');
  let n = '0';
  try { n = sql(`UPDATE users SET role = 'admin' WHERE email = '${mail}'; SELECT COUNT(*) FROM users WHERE email = '${mail}'`, 'empire'); } catch { /* no tables yet */ }
  console.log(n === '1' ? `${mail} is now an admin. Sign in at http://127.0.0.1:${GAME}/admin` : `There is no account with ${mail}. Create it in the game first.`);
  if (children.length) { try { execFileSync(bin('mariadb-admin'), ['--no-defaults', '-uroot', '-h127.0.0.1', `-P${DB}`, 'shutdown'], { stdio: 'ignore' }); } catch { children[0].kill(); } }
  process.exit(n === '1' ? 0 : 1);
}

// ---- Sign-in service and game
if (!existsSync(join(root, 'dist', 'index.html'))) stop('The game is not built yet. Run: npm run build');
for (const [port, what] of [[PHP, 'The sign-in service'], [GAME, 'The game']]) if (await busy(port)) stop(`${what} cannot start because port ${port} is in use. Close the other window that runs the game and try again.`);
const env = { ...process.env, EMPIRE_DB_HOST: `127.0.0.1;port=${DB}`, EMPIRE_DB_NAME: 'empire', EMPIRE_DB_USER: 'empire', EMPIRE_DB_PASS: secret.db, EMPIRE_APP_KEY: secret.app, EMPIRE_WS_ADMIN_KEY: secret.ws, EMPIRE_FIRST_ADMIN: '1', PHP_CLI_SERVER_WORKERS: '4', PHP_API: `http://127.0.0.1:${PHP}`, PORT: String(GAME) };
children.push(spawn(php, [...ext(php), '-d', 'log_errors=1', '-d', `error_log=${join(local, 'php-errors.log')}`, '-S', `127.0.0.1:${PHP}`, '-t', join(root, 'public')], { env, stdio: 'ignore' }));
const game = spawn(process.execPath, [join(root, 'server.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
children.push(game);
for (let i = 0; i < 40 && !((await busy(PHP)) && (await busy(GAME))); i++) await sleep(150);
let admins = '0';
try { admins = sql("SELECT COUNT(*) FROM users WHERE role = 'admin'", 'empire'); } catch { /* created on the first visit */ }
console.log(`
  Game        http://127.0.0.1:${GAME}
  Admin panel http://127.0.0.1:${GAME}/admin
${admins === '0' ? '\n  There is no admin yet. The first account you create in the game becomes the admin.\n' : ''}
  Key for Admin > Connections > Game server: ${secret.ws}

  Press Ctrl+C to stop.
`);
let closing = false;
const close = () => { if (closing) return; closing = true; for (const c of children.slice(wasRunning ? 0 : 1)) c.kill(); if (!wasRunning) { try { execFileSync(bin('mariadb-admin'), ['--no-defaults', '-uroot', '-h127.0.0.1', `-P${DB}`, 'shutdown'], { stdio: 'ignore' }); } catch { children[0].kill(); } } process.exit(0); };
process.on('SIGINT', close); process.on('SIGTERM', close); if (win) process.on('SIGBREAK', close);
game.on('exit', close);
