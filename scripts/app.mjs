/** Builds the game for the phone app and copies it into the Android project (and the iPhone one, if it was added). */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (file, ...args) => execFileSync(process.execPath, [path.join(root, 'node_modules', file), ...args], { cwd: root, stdio: 'inherit' });

if (!process.env.VITE_WS_URL) console.warn('\nVITE_WS_URL is not set. This build will look for rooms and matches on the website itself.\nFor online play, set it to the address of the game server, for example wss://play.example.com\n');
run('typescript/bin/tsc');
run('vite/bin/vite.js', 'build', '--mode', 'app', '--outDir', 'dist-app', '--emptyOutDir');
// Server code and website files have no place inside an app that anyone can unpack
for (const f of ['api', '.htaccess', 'sw.js', 'manifest.webmanifest']) fs.rmSync(path.join(root, 'dist-app', f), { recursive: true, force: true });
for (const os of ['android', 'ios']) if (fs.existsSync(path.join(root, os))) run('@capacitor/cli/bin/capacitor', 'sync', os);
