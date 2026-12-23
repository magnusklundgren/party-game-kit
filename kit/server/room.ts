import { randomInt, randomUUID } from 'node:crypto';
import {
  Reject,
  type Ack, type Action, type Ctx, type GameRules, type HostCommand, type Lang, type Player,
  type Role, type RoomView, type Stage, type Text,
} from '../contract.ts';
import type { Store } from './store.ts';

const MAX_PLAYERS = 200;
const MAX_NAME = 20;
const ADD_TIME_MS = 15_000;
/** After a restart, phones need a moment to reconnect before a timer may run out. */
const RESTART_GRACE_MS = 10_000;

interface SavedPlayer {
  id: string;
  name: string;
  /** Secret id of the phone. Null once the host has released the name. */
  device: string | null;
}

export interface RoomState {
  version: 1;
  stage: Stage;
  gameId: string | null;
  game: unknown;
  step: number;
  paused: boolean;
  /** endsAt is null while paused. leftMs is what remained at that moment. */
  timer: { endsAt: number | null; leftMs: number; totalMs: number } | null;
  players: SavedPlayer[];
  seed: number;
}

export interface RoomOptions {
  games: readonly GameRules[];
  store: Store<RoomState>;
  lang?: Lang;
  partyName?: string;
  joinUrl?: string;
  /** With a guest list people pick their name. Without one they type it. */
  guests?: readonly string[] | null;
  log?: (message: string, error?: unknown) => void;
}

const say = {
  bug: { en: 'Something went wrong. Try again.', da: 'Noget gik galt. Prøv igen.' },
  stale: { en: 'Too late, the game has moved on.', da: 'For sent, spillet er gået videre.' },
  paused: { en: 'The game is paused.', da: 'Spillet er på pause.' },
  notPlaying: { en: 'No game is running.', da: 'Der er ikke et spil i gang.' },
  notJoined: { en: 'Join first.', da: 'Vær med først.' },
  noGame: { en: 'Unknown game.', da: 'Ukendt spil.' },
  noPlayer: { en: 'That player has left.', da: 'Den spiller er gået.' },
  badName: { en: `Write a name of up to ${MAX_NAME} letters.`, da: `Skriv et navn på højst ${MAX_NAME} tegn.` },
  notOnList: { en: 'That name is not on the guest list.', da: 'Navnet er ikke på gæstelisten.' },
  taken: {
    en: 'That name is taken. Add a letter, or ask the host to release it.',
    da: 'Navnet er taget. Tilføj et bogstav, eller bed værten om at frigive det.',
  },
  full: { en: 'The party is full.', da: 'Festen er fuld.' },
  tooFew: (n: number): Text => ({ en: `This game needs ${n} players.`, da: `Spillet kræver ${n} spillere.` }),
};

const sameName = (a: string, b: string) => a.toLocaleLowerCase('da') === b.toLocaleLowerCase('da');

function freshState(): RoomState {
  return {
    version: 1, stage: 'lobby', gameId: null, game: null, step: 0,
    paused: false, timer: null, players: [], seed: randomInt(2 ** 31),
  };
}

/**
 * One party: who is here, which game is running, and its clock. It knows nothing
 * about sockets. Every change goes through `change`, which works on a copy, so a
 * rejected action or a bug in a game leaves the party exactly as it was.
 */
export class Room {
  private state: RoomState;
  private readonly options: RoomOptions;
  private readonly log: (message: string, error?: unknown) => void;
  private readonly listeners = new Set<() => void>();
  /** Open connections per phone. Not saved: after a restart nobody is connected. */
  private readonly connections = new Map<string, number>();
  private alarm: ReturnType<typeof setTimeout> | undefined;

  constructor(options: RoomOptions) {
    this.options = options;
    this.log = options.log ?? ((message, error) => console.error(message, error ?? ''));
    this.state = options.store.load() ?? freshState();
    if (this.state.gameId && !this.findGame(this.state.gameId)) {
      this.log(`Saved game "${this.state.gameId}" no longer exists. Back to the lobby.`);
      this.toLobby(this.state);
    }
    const timer = this.state.timer;
    if (timer?.endsAt) timer.endsAt = Math.max(timer.endsAt, Date.now() + RESTART_GRACE_MS);
    this.setAlarm();
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  close(): void {
    clearTimeout(this.alarm);
    this.listeners.clear();
  }

  /* -------------------------------------------------------------- people */

  connect(device: string): void {
    this.connections.set(device, (this.connections.get(device) ?? 0) + 1);
    this.notify();
  }

  disconnect(device: string): void {
    const left = (this.connections.get(device) ?? 1) - 1;
    if (left > 0) this.connections.set(device, left);
    else this.connections.delete(device);
    this.notify();
  }

  /** `takeOver` moves a guest-list name from another phone to this one. */
  join(device: string, rawName: unknown, takeOver = false): Ack {
    return this.change((s) => {
      let name = typeof rawName === 'string' ? rawName.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
      if (!/[\p{L}\p{N}]/u.test(name) || name.length > MAX_NAME && !this.options.guests) throw new Reject(say.badName);
      if (this.options.guests) {
        const listed = this.options.guests.find((g) => sameName(g, name));
        if (!listed) throw new Reject(say.notOnList);
        name = listed;
      }

      const existing = s.players.find((p) => sameName(p.name, name));
      if (existing?.device === device) return;
      if (existing?.device && !(takeOver && this.options.guests)) throw new Reject(say.taken);
      if (!existing && s.players.length >= MAX_PLAYERS) throw new Reject(say.full);

      // A phone is one person at a time.
      for (const p of s.players) if (p.device === device) p.device = null;
      if (existing) existing.device = device;
      else s.players.push({ id: randomUUID(), name, device });
    });
  }

  /** "Not you?" The player keeps their place, so the name can be picked again. */
  leave(device: string): Ack {
    return this.change((s) => {
      const player = s.players.find((p) => p.device === device);
      if (!player) return;
      if (s.stage === 'lobby') s.players = s.players.filter((p) => p !== player);
      else player.device = null;
    });
  }

  /* ------------------------------------------------------------- actions */

  playerAction(device: string, action: Action, step: number): Ack {
    return this.change((s) => {
      const player = s.players.find((p) => p.device === device);
      if (!player) throw new Reject(say.notJoined);
      const game = this.running(s);
      this.checkStep(s, step);
      if (s.paused) throw new Reject(say.paused);
      game.onPlayer(s.game, player.id, action, this.ctx(s));
    });
  }

  /** `step` is the step the host was looking at, so a double tap can't skip one. */
  hostCommand(command: HostCommand, step: number): Ack {
    return this.change((s) => {
      switch (command.type) {
        case 'start': {
          this.checkStep(s, step);
          if (s.stage !== 'lobby') throw new Stale();
          const game = this.findGame(command.gameId);
          if (!game) throw new Reject(say.noGame);
          if (s.players.length < game.minPlayers) throw new Reject(say.tooFew(game.minPlayers));
          s.stage = 'playing';
          s.gameId = game.id;
          s.step += 1;
          s.game = game.start(this.ctx(s));
          return;
        }
        case 'pause':
          this.running(s);
          if (s.paused) return;
          s.paused = true;
          if (s.timer?.endsAt) {
            s.timer.leftMs = Math.max(0, s.timer.endsAt - Date.now());
            s.timer.endsAt = null;
          }
          return;
        case 'resume':
          this.running(s);
          if (!s.paused) return;
          s.paused = false;
          if (s.timer) s.timer.endsAt = Date.now() + s.timer.leftMs;
          return;
        case 'addTime':
          this.running(s);
          this.checkStep(s, step);
          if (!s.timer) return;
          s.timer.totalMs += ADD_TIME_MS;
          if (s.timer.endsAt) s.timer.endsAt += ADD_TIME_MS;
          else s.timer.leftMs += ADD_TIME_MS;
          return;
        case 'lobby':
          this.toLobby(s);
          return;
        case 'remove': {
          if (!s.players.some((p) => p.id === command.playerId)) throw new Reject(say.noPlayer);
          s.players = s.players.filter((p) => p.id !== command.playerId);
          return;
        }
        case 'release': {
          const player = s.players.find((p) => p.id === command.playerId);
          if (!player) throw new Reject(say.noPlayer);
          player.device = null;
          return;
        }
        case 'game': {
          const game = this.running(s);
          this.checkStep(s, step);
          if (s.paused) throw new Reject(say.paused);
          game.onHost(s.game, command.action, this.ctx(s));
          return;
        }
        default:
          throw new Reject(say.bug);
      }
    });
  }

  /* --------------------------------------------------------------- views */

  view(role: Role, device: string | null): RoomView {
    const s = this.state;
    const players = this.players(s);
    const game = s.gameId ? this.findGame(s.gameId) : undefined;
    const meIndex = role === 'phone' && device ? s.players.findIndex((p) => p.device === device) : -1;
    const me = players[meIndex] ?? null;

    let gameView: unknown = null;
    if (game && role === 'tv') gameView = game.tvView(s.game, players);
    if (game && role === 'host') gameView = game.hostView(s.game, players);
    if (game && me) gameView = game.phoneView(s.game, me.id, players);

    const { guests } = this.options;
    return {
      role,
      lang: this.options.lang ?? 'en',
      partyName: this.options.partyName ?? 'Party Game Kit',
      joinUrl: this.options.joinUrl ?? '',
      now: Date.now(),
      stage: s.stage,
      step: s.step,
      paused: s.paused,
      timer: s.timer,
      gameId: s.gameId,
      gameTitle: game?.title ?? null,
      players,
      me,
      game: gameView,
      guests: role === 'phone' && !me && guests
        ? guests.map((name) => ({ name, taken: s.players.some((p) => p.device && sameName(p.name, name)) }))
        : null,
      host: role === 'host'
        ? {
            games: this.options.games.map(({ id, title, minPlayers }) => ({ id, title, minPlayers })),
            buttons: game && s.stage === 'playing' ? game.hostButtons(s.game as never) : [],
          }
        : null,
    };
  }

  /* ----------------------------------------------------------- internals */

  private change(edit: (draft: RoomState) => void): Ack {
    const draft = structuredClone(this.state);
    try {
      edit(draft);
    } catch (error) {
      if (error instanceof Stale) return { ok: false, error: say.stale, stale: true };
      if (error instanceof Reject) return { ok: false, error: error.text };
      this.log('Bug: an action failed and was undone.', error);
      return { ok: false, error: say.bug };
    }
    this.state = draft;
    this.setAlarm();
    try {
      this.options.store.save(draft);
    } catch (error) {
      // A full disk should not stop the party. Only a restart would now lose this.
      this.log('Could not save the party.', error);
    }
    this.notify();
    return { ok: true };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private setAlarm(): void {
    clearTimeout(this.alarm);
    const endsAt = this.state.timer?.endsAt;
    if (!endsAt) return;
    this.alarm = setTimeout(() => {
      if (Date.now() < endsAt) return this.setAlarm(); // timers can fire a little early
      const result = this.change((s) => {
        s.timer = null;
        this.running(s).onTimeout(s.game, this.ctx(s));
      });
      // If the game's own handler failed, stop the clock and leave it to the host.
      if (!result.ok) this.change((s) => void (s.timer = null));
    }, Math.max(0, endsAt - Date.now()));
  }

  private ctx(s: RoomState): Ctx {
    return {
      players: this.players(s),
      random: () => {
        // mulberry32: small, and its whole state is one saved number.
        s.seed = (s.seed + 0x6d2b79f5) | 0;
        let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
      },
      nextStep: (limitMs) => {
        s.step += 1;
        s.timer = limitMs ? { endsAt: Date.now() + limitMs, leftMs: limitMs, totalMs: limitMs } : null;
      },
      end: () => {
        s.stage = 'over';
        s.step += 1;
        s.timer = null;
      },
    };
  }

  private players(s: RoomState): Player[] {
    return s.players.map(({ id, name, device }) => ({
      id, name, online: device !== null && this.connections.has(device),
    }));
  }

  private toLobby(s: RoomState): void {
    // The step keeps counting, so taps from the old game can't hit the next one.
    Object.assign(s, { stage: 'lobby', gameId: null, game: null, step: s.step + 1, paused: false, timer: null });
  }

  private findGame(id: string): GameRules | undefined {
    return this.options.games.find((g) => g.id === id);
  }

  private running(s: RoomState): GameRules {
    const game = s.stage === 'playing' && s.gameId ? this.findGame(s.gameId) : undefined;
    if (!game) throw new Reject(say.notPlaying);
    return game;
  }

  private checkStep(s: RoomState, step: number): void {
    if (step !== s.step) throw new Stale();
  }
}

class Stale extends Error {}
