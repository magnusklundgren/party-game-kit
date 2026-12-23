// A party you can try alone: invented guests join and play. You are the host.
// Usage: npm run demo [-- number of guests]
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import { questions } from '../games/closest/questions.ts';
import type { PhoneView } from '../games/closest/rules.ts';
import type { RoomView } from '../kit/contract.ts';

const NAMES = ['Alma', 'Birk', 'Clara', 'Dagny', 'Eskil', 'Freja', 'Gorm', 'Hedda', 'Ivar', 'Johanne', 'Karla', 'Loke'];
const count = Number(process.argv[2] ?? NAMES.length);
const port = process.env.PORT ??= '3000';

// A throwaway party, so the demo never touches a real one in data/.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'party-demo-'));
process.env.DATA_DIR = dataDir;
process.env.PARTY_NAME ??= 'Demo party';
process.on('exit', () => fs.rmSync(dataDir, { recursive: true, force: true }));
process.argv.push('--dev');
await import('../kit/server/main.ts');

for (let i = 0; i < count; i++) {
  const name = NAMES[i] ?? `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}`;
  setTimeout(() => guest(name), 500 + i * 300);
}

function guest(name: string): void {
  const socket = io(`http://localhost:${port}`, {
    transports: ['websocket'],
    auth: { role: 'phone', device: randomBytes(16).toString('hex') },
  });
  socket.on('connect', () => socket.emit('join', name, false, () => {}));

  let guessedAt = -1;
  socket.on('view', (view: RoomView) => {
    const game = view.game as PhoneView | null;
    if (view.gameId !== 'closest' || game?.phase !== 'guess' || view.paused || guessedAt === view.step) return;
    guessedAt = view.step;
    // The bots peek at the question list, then miss by up to a third.
    const answer = questions.find((q) => q.text.en === game.question.en)?.answer ?? 100;
    const spread = answer > 1900 && answer < 2100 ? 0.02 : 0.33;
    const value = Math.round(answer * (1 + (Math.random() * 2 - 1) * spread));
    setTimeout(() => socket.emit('act', { type: 'guess', value }, view.step, () => {}), 1500 + Math.random() * 12_000);
  });
}
