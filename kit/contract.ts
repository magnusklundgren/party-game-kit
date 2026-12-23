// The contract between the kit and a game, and the messages between server and
// browser. Imported by both sides, so nothing here may depend on Node or the DOM.

export type Lang = 'en' | 'da';
/** Everything people read is written in both languages. PARTY_LANG picks one. */
export type Text = Record<Lang, string>;

export interface Player {
  id: string;
  name: string;
  online: boolean;
}

/** What a phone or the host sends. The fields come from a browser: check them. */
export interface Action {
  type: string;
  [field: string]: unknown;
}

export interface Ctx {
  /** Everyone who has joined, including people who joined after the game began. */
  players: readonly Player[];
  /** Use this instead of Math.random(), so a game can be replayed in a test. */
  random(): number;
  /**
   * Move on to a new step, with a time limit or without one. Taps meant for the
   * previous step are rejected from here on.
   */
  nextStep(limitMs?: number): void;
  /** The game is over. The last views stay up until the host returns to the lobby. */
  end(): void;
}

export interface HostButton {
  action: Action;
  label: Text;
  /** Asks "are you sure?" with this text first. */
  confirm?: Text;
}

/**
 * The rules of one game, with no knowledge of sockets, timers or storage.
 *
 * `State` must be plain JSON. Handlers change the state they are given. If they
 * throw, the change is thrown away: `Reject` tells the person why, and any other
 * error is logged as a bug.
 *
 * The three views are the only way state leaves the server. The TV and phone
 * views must never hold anything that would spoil the game.
 */
export interface GameRules<State = any> {
  id: string;
  title: Text;
  minPlayers: number;
  start(ctx: Ctx): State;
  onPlayer(state: State, playerId: string, action: Action, ctx: Ctx): void;
  onHost(state: State, action: Action, ctx: Ctx): void;
  onTimeout(state: State, ctx: Ctx): void;
  tvView(state: State, players: readonly Player[]): unknown;
  phoneView(state: State, playerId: string, players: readonly Player[]): unknown;
  hostView(state: State, players: readonly Player[]): unknown;
  hostButtons(state: State): HostButton[];
}

export class Reject extends Error {
  readonly text: Text;
  constructor(text: Text) {
    super(text.en);
    this.text = text;
  }
}

/* ------------------------------------------------------------------- wire */

export type Role = 'phone' | 'tv' | 'host';
export type Stage = 'lobby' | 'playing' | 'over';

export interface TimerView {
  /** Server clock. Null while paused. */
  endsAt: number | null;
  leftMs: number;
  totalMs: number;
}

export interface RoomView {
  role: Role;
  lang: Lang;
  partyName: string;
  joinUrl: string;
  /** Server clock when this was sent, so countdowns survive a wrong phone clock. */
  now: number;
  stage: Stage;
  step: number;
  paused: boolean;
  timer: TimerView | null;
  gameId: string | null;
  gameTitle: Text | null;
  players: Player[];
  /** The player using this phone. Null for the TV, the host and new phones. */
  me: Player | null;
  /** The view made by the game for this role. */
  game: unknown;
  /** With a guest list: who can be picked. Only sent to phones that have not joined. */
  guests: Array<{ name: string; taken: boolean }> | null;
  host: {
    games: Array<{ id: string; title: Text; minPlayers: number }>;
    buttons: HostButton[];
  } | null;
}

export type HostCommand =
  | { type: 'start'; gameId: string }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'addTime' }
  | { type: 'lobby' }
  | { type: 'remove'; playerId: string }
  | { type: 'release'; playerId: string }
  | { type: 'game'; action: Action };

/** `stale` means the tap belonged to a step that is already over. */
export type Ack = { ok: true } | { ok: false; error: Text; stale?: true };
