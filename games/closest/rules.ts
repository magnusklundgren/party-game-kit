import { Reject, type Ctx, type GameRules, type HostButton, type Player, type Text } from '../../kit/contract.ts';
import { questions } from './questions.ts';

export const GUESS_MS = 30_000;
const EXACT_BONUS = 2;
const MAX_GUESS = 1e12;

export interface State {
  phase: 'guess' | 'reveal' | 'final';
  /** Question indexes in playing order. */
  order: number[];
  round: number;
  guesses: Record<string, number>;
  points: Record<string, number>;
  totals: Record<string, number>;
}

export interface ResultRow {
  id: string;
  name: string;
  guess: number;
  points: number;
}
export interface StandingRow {
  id: string;
  name: string;
  total: number;
  rank: number;
}

interface Common {
  round: number;
  rounds: number;
  question: Text;
  unit: Text;
}
export type TvView = Common & (
  | { phase: 'guess'; guessed: string[] }
  | { phase: 'reveal'; answer: number; results: ResultRow[]; standings: StandingRow[] }
  | { phase: 'final'; standings: StandingRow[] }
);
export type PhoneView = Common & {
  phase: State['phase'];
  guess: number | null;
  /** Null until the answer is out. */
  answer: number | null;
  points: number;
  total: number;
  rank: number;
};
export type HostView = Common & { phase: State['phase']; answer: number; guessed: number; players: number };

/** Closest gets 3, then 2, then 1, plus a bonus for an exact hit. Ties share a place. */
export function score(guesses: Record<string, number>, answer: number): Record<string, number> {
  const distance = (guess: number) => Math.abs(guess - answer);
  const all = Object.values(guesses).map(distance);
  return Object.fromEntries(Object.entries(guesses).map(([id, guess]) => {
    const closer = all.filter((d) => d < distance(guess)).length;
    return [id, Math.max(0, 3 - closer) + (guess === answer ? EXACT_BONUS : 0)];
  }));
}

export function standings(state: State, players: readonly Player[]): StandingRow[] {
  const total = (id: string) => state.totals[id] ?? 0;
  return players
    .map(({ id, name }) => ({
      id, name, total: total(id),
      rank: 1 + players.filter((p) => total(p.id) > total(id)).length,
    }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'da'));
}

const current = (s: State) => questions[s.order[s.round] ?? 0]!;

function common(s: State): Common {
  const { text, unit } = current(s);
  return { round: s.round + 1, rounds: s.order.length, question: text, unit };
}

function results(s: State, players: readonly Player[]): ResultRow[] {
  const { answer } = current(s);
  return players
    .flatMap(({ id, name }) => {
      const guess = s.guesses[id];
      return guess === undefined ? [] : [{ id, name, guess, points: s.points[id] ?? 0 }];
    })
    .sort((a, b) => Math.abs(a.guess - answer) - Math.abs(b.guess - answer) || a.name.localeCompare(b.name, 'da'));
}

function reveal(s: State, ctx: Ctx): void {
  s.phase = 'reveal';
  s.points = score(s.guesses, current(s).answer);
  for (const [id, points] of Object.entries(s.points)) s.totals[id] = (s.totals[id] ?? 0) + points;
  ctx.nextStep();
}

export const closest: GameRules<State> = {
  id: 'closest',
  title: { en: 'Closest wins', da: 'Tættest på' },
  minPlayers: 2,

  start(ctx) {
    const order = questions.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(ctx.random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    ctx.nextStep(GUESS_MS);
    return { phase: 'guess', order, round: 0, guesses: {}, points: {}, totals: {} };
  },

  onPlayer(s, playerId, action) {
    const guess = action.value;
    if (action.type !== 'guess' || s.phase !== 'guess' || typeof guess !== 'number'
      || !Number.isInteger(guess) || Math.abs(guess) > MAX_GUESS) {
      throw new Reject({ en: 'Write a whole number.', da: 'Skriv et helt tal.' });
    }
    s.guesses[playerId] = guess; // a new guess replaces the old one until time is up
  },

  onHost(s, action, ctx) {
    if (action.type === 'reveal' && s.phase === 'guess') return reveal(s, ctx);
    if (action.type === 'next' && s.phase === 'reveal') {
      if (s.round + 1 >= s.order.length) {
        s.phase = 'final';
        return ctx.end();
      }
      s.round += 1;
      s.phase = 'guess';
      s.guesses = {};
      s.points = {};
      return ctx.nextStep(GUESS_MS);
    }
    throw new Reject({ en: 'That is not possible right now.', da: 'Det kan man ikke lige nu.' });
  },

  onTimeout: reveal,

  tvView(s, players): TvView {
    if (s.phase === 'guess') {
      return { ...common(s), phase: 'guess', guessed: players.filter((p) => p.id in s.guesses).map((p) => p.id) };
    }
    if (s.phase === 'final') return { ...common(s), phase: 'final', standings: standings(s, players) };
    return {
      ...common(s), phase: 'reveal', answer: current(s).answer,
      results: results(s, players), standings: standings(s, players),
    };
  },

  phoneView(s, playerId, players): PhoneView {
    return {
      ...common(s),
      phase: s.phase,
      guess: s.guesses[playerId] ?? null,
      answer: s.phase === 'guess' ? null : current(s).answer,
      points: s.points[playerId] ?? 0,
      total: s.totals[playerId] ?? 0,
      rank: standings(s, players).find((row) => row.id === playerId)?.rank ?? players.length,
    };
  },

  hostView(s, players): HostView {
    return {
      ...common(s), phase: s.phase, answer: current(s).answer,
      guessed: players.filter((p) => p.id in s.guesses).length, players: players.length,
    };
  },

  hostButtons(s): HostButton[] {
    if (s.phase === 'guess') {
      return [{ action: { type: 'reveal' }, label: { en: 'Show the answer', da: 'Vis svaret' } }];
    }
    const last = s.round + 1 >= s.order.length;
    return [{
      action: { type: 'next' },
      label: last ? { en: 'Show the winner', da: 'Vis vinderen' } : { en: 'Next question', da: 'Næste spørgsmål' },
    }];
  },
};
