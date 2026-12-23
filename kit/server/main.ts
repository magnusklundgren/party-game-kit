import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { games } from '../../games/rules.ts';
import type { Lang } from '../contract.ts';
import { Room, type RoomState } from './room.ts';
import { createPartyServer } from './server.ts';
import { fileStore } from './store.ts';

const env = process.env;
const port = Number(env.PORT ?? 3000);
const dataDir = path.resolve(env.DATA_DIR ?? 'data');
const lang = (env.PARTY_LANG ?? 'en') as Lang;
if (lang !== 'en' && lang !== 'da') throw new Error('PARTY_LANG must be "en" or "da".');

fs.mkdirSync(dataDir, { recursive: true });
const publicUrl = (env.PUBLIC_URL || `http://${lanAddress()}:${port}`).replace(/\/$/, '');
const hostToken = readHostToken();

const room = new Room({
  games,
  store: fileStore<RoomState>(path.join(dataDir, 'party.json'), 1),
  lang,
  partyName: env.PARTY_NAME || 'Party Game Kit',
  joinUrl: publicUrl,
  guests: readGuests(),
});
const party = await createPartyServer({ room, hostToken, dev: process.argv.includes('--dev') });

party.server.listen(port, () => {
  console.log(`\n  TV      ${publicUrl}/tv`);
  console.log(`  Host    ${publicUrl}/host#${hostToken}   (keep this one to yourself)`);
  console.log(`  Guests  ${publicUrl}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(0), 2000).unref();
    void party.close().then(() => process.exit(0));
  });
}

/** Made on first start and kept, so the host link survives a restart. */
function readHostToken(): string {
  if (env.HOST_TOKEN) {
    if (env.HOST_TOKEN.length < 16) throw new Error('HOST_TOKEN must be at least 16 characters.');
    return env.HOST_TOKEN;
  }
  const file = path.join(dataDir, 'host-token');
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(18).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

/** GUESTS_FILE is a JSON list of names. */
function readGuests(): string[] | null {
  if (!env.GUESTS_FILE) return null;
  const names: unknown = JSON.parse(fs.readFileSync(env.GUESTS_FILE, 'utf8'));
  if (!Array.isArray(names) || !names.every((n) => typeof n === 'string' && n.trim())) {
    throw new Error('GUESTS_FILE must be a JSON list of names, like ["Anna", "Bo"].');
  }
  const list = names.map((n: string) => n.normalize('NFC').replace(/\s+/g, ' ').trim());
  if (new Set(list.map((n) => n.toLocaleLowerCase('da'))).size !== list.length) {
    throw new Error('GUESTS_FILE has the same name twice. Add an initial to tell them apart.');
  }
  return list;
}

/** Phones can't open "localhost", so the QR code needs the network address. */
function lanAddress(): string {
  const all = Object.entries(os.networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|tun|wg|tailscale)/.test(name))
    .flatMap(([, addresses]) => addresses ?? []);
  return all.find((a) => a.family === 'IPv4' && !a.internal)?.address ?? 'localhost';
}
