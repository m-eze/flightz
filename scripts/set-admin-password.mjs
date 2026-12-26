// Sets a new password for the admin account on the live site. You type it here; it is never
// shown, logged or saved, only its bcrypt hash goes to the database.
// Usage: node scripts/set-admin-password.mjs [--dry-run]
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { connect } from './db.mjs';

const DRY = process.argv.includes('--dry-run');
const MIN = 14;
const file = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const stop = (msg) => { console.error(`\n${msg} The password was not changed.`); process.exit(1); };

function askHidden(label) {
  process.stdout.write(label);
  const rl = createInterface({ input: process.stdin, output: new Writable({ write: (_c, _e, done) => done() }), terminal: true });
  return new Promise((resolve) => {
    rl.on('SIGINT', () => stop('Stopped.'));
    rl.question('', (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

if (!process.stdin.isTTY) stop('Run this in a terminal, so you can type the password.');
const url = process.env.DATABASE_URL || readFileSync(file('.env.local'), 'utf8').match(/^\s*DATABASE_URL\s*=\s*["']?(.*?)["']?\s*$/m)?.[1];
if (!url) stop('DATABASE_URL is missing from .env.local.');
const sql = connect(url);

const admins = await sql.query(`select id, email from "User" where role = 'admin'`).catch((e) => stop(`Couldn't reach the database (${e.message}).`));
if (admins.length !== 1) stop(`Expected one admin account, found ${admins.length}.`);
const [admin] = admins;
console.log(`New password for ${admin.email}. Use at least ${MIN} characters; nothing shows while you type.`);

const password = await askHidden('New password: ');
if (password.length < MIN) stop(`That's ${password.length} characters; it needs at least ${MIN}.`);
if (Buffer.byteLength(password) > 72) stop("That's too long; keep it under 72 characters."); // bcrypt ignores the rest
if (password !== await askHidden('Type it again: ')) stop("Those two didn't match.");

const hash = await bcrypt.hash(password, 12);
if (DRY) { console.log('Dry run: everything checks out, nothing was changed.'); process.exit(0); }

try {
  await sql.query(`update "User" set "passwordHash" = $1 where id = $2`, [hash, admin.id]);
  const [now] = await sql.query(`select "passwordHash" h from "User" where id = $1`, [admin.id]);
  if (!(await bcrypt.compare(password, now.h))) throw new Error('the new password did not save');
} catch (e) {
  console.error(`\nCouldn't confirm the change (${e.message}). Try signing in with the new password; if it fails, run this again.`);
  process.exit(1);
}
console.log('Done. Sign in with your new password.');

// The old password no longer works, so don't leave it lying around.
try {
  const path = file('.admin-credentials.json'), saved = JSON.parse(readFileSync(path, 'utf8'));
  if (saved.email === admin.email && saved.password) {
    delete saved.password;
    writeFileSync(path, JSON.stringify(saved, null, 2) + '\n', { mode: 0o600 });
    console.log('Removed the old password from .admin-credentials.json. Keep the new one in your password manager.');
  }
} catch { /* no saved file */ }
