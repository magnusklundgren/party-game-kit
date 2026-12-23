import { Reject, type GameRules } from '../kit/contract.ts';
import { Room, type RoomOptions, type RoomState } from '../kit/server/room.ts';
import { memoryStore } from '../kit/server/store.ts';

/** The smallest game that uses the whole contract, to test the kit without a real one. */
export const toy: GameRules<{ secret: string; taps: Record<string, number>; timeouts: number }> = {
  id: 'toy',
  title: { en: 'Toy', da: 'Legetøj' },
  minPlayers: 1,
  start(ctx) {
    ctx.nextStep(10_000);
    return { secret: `s3cret-${ctx.random()}`, taps: {}, timeouts: 0 };
  },
  onPlayer(s, id, action) {
    s.taps[id] = (s.taps[id] ?? 0) + 1;
    if (action.type === 'crash') throw new Error('bug in the game');
    if (action.type === 'illegal') throw new Reject({ en: 'No.', da: 'Nej.' });
  },
  onHost(s, action, ctx) {
    if (action.type === 'next') ctx.nextStep(10_000);
    if (action.type === 'end') ctx.end();
    if (action.type === 'trap') s.secret = 'trap';
  },
  onTimeout(s, ctx) {
    if (s.secret === 'trap') throw new Error('bug in the timeout');
    s.timeouts += 1;
    ctx.nextStep();
  },
  tvView: (s) => ({ taps: s.taps, timeouts: s.timeouts }),
  phoneView: (s, id) => ({ mine: s.taps[id] ?? 0 }),
  hostView: (s) => ({ secret: s.secret }),
  hostButtons: () => [{ action: { type: 'next' }, label: { en: 'Next', da: 'Næste' } }],
};

export const quiet = () => {};
export function makeRoom(options: Partial<RoomOptions> = {}) {
  const store = options.store ?? memoryStore<RoomState>();
  const room = new Room({ games: [toy], log: quiet, ...options, store });
  return { room, store };
}
