import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Room } from '../kit/server/room.ts';
import { makeRoom, toy } from './toy.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const step = (room: Room) => room.view('host', null).step;
const names = (room: Room) => room.view('tv', null).players.map((p) => p.name);
const timeouts = (room: Room) => (room.view('tv', null).game as { timeouts: number }).timeouts;
const mine = (room: Room, device: string) => (room.view('phone', device).game as { mine: number }).mine;
const tap = (room: Room, device: string, type = 'tap', at = step(room)) => room.playerAction(device, { type }, at);

function playing(options?: Parameters<typeof makeRoom>[0]) {
  const made = makeRoom(options);
  made.room.join('a', 'Alma');
  made.room.join('b', 'Birk');
  expect(made.room.hostCommand({ type: 'start', gameId: 'toy' }, step(made.room))).toEqual({ ok: true });
  return made;
}

describe('joining', () => {
  it('tidies names and refuses empty, long and taken ones', () => {
    const { room } = makeRoom();
    expect(room.join('a', '  Alma   B ').ok).toBe(true);
    expect(room.join('b', 'ALMA b').ok).toBe(false);
    for (const bad of ['', '   ', '...', 'x'.repeat(21), 7, null, { a: 1 }]) expect(room.join('b', bad).ok).toBe(false);
    expect(names(room)).toEqual(['Alma B']);
  });

  it('keeps one phone to one name', () => {
    const { room } = makeRoom();
    room.join('a', 'Alma');
    room.join('a', 'Alma');
    room.leave('a');
    room.join('a', 'Clara');
    expect(names(room)).toEqual(['Clara']);
  });

  it('with a guest list, takes only listed names and can move one to a new phone', () => {
    const { room } = makeRoom({ guests: ['Alma', 'Birk'] });
    expect(room.join('a', 'Mallory').ok).toBe(false);
    expect(room.join('a', 'alma').ok).toBe(true);
    expect(room.view('phone', 'b').guests).toEqual([{ name: 'Alma', taken: true }, { name: 'Birk', taken: false }]);
    expect(room.join('b', 'Alma').ok).toBe(false);
    expect(room.join('b', 'Alma', true).ok).toBe(true);
    expect(room.view('phone', 'a').me).toBeNull();
    expect(room.view('phone', 'b').me?.name).toBe('Alma');
  });

  it('without a guest list, nobody can take over a name by asking for it', () => {
    const { room } = makeRoom();
    room.join('a', 'Alma');
    expect(room.join('b', 'Alma', true).ok).toBe(false);
  });
});

describe('phones that come and go', () => {
  it('keeps the player and their points when the phone disconnects', () => {
    const { room } = playing();
    room.connect('a');
    tap(room, 'a');
    room.disconnect('a');
    expect(room.view('tv', null).players[0]).toMatchObject({ name: 'Alma', online: false });
    room.connect('a');
    expect(room.view('phone', 'a').me?.online).toBe(true);
    expect(mine(room, 'a')).toBe(1);
  });

  it('counts a phone with two tabs as online until both close', () => {
    const { room } = playing();
    room.connect('a');
    room.connect('a');
    room.disconnect('a');
    expect(room.view('phone', 'a').me?.online).toBe(true);
  });

  it('gives the points to a new phone after the host releases the name', () => {
    const { room } = playing();
    tap(room, 'a');
    const id = room.view('phone', 'a').me!.id;
    room.hostCommand({ type: 'release', playerId: id }, step(room));
    expect(room.view('phone', 'a').me).toBeNull();
    room.join('new-phone', 'Alma');
    expect(mine(room, 'new-phone')).toBe(1);
  });

  it('keeps the place of someone who leaves mid-game', () => {
    const { room } = playing();
    tap(room, 'a');
    room.leave('a');
    room.join('a', 'Alma');
    expect(mine(room, 'a')).toBe(1);
  });
});

describe('taps', () => {
  it('ignores the second half of a double tap', () => {
    const { room } = playing();
    const seen = step(room);
    expect(room.hostCommand({ type: 'game', action: { type: 'next' } }, seen).ok).toBe(true);
    expect(room.hostCommand({ type: 'game', action: { type: 'next' } }, seen)).toMatchObject({ ok: false, stale: true });
    expect(step(room)).toBe(seen + 1);
  });

  it('rejects an answer that belongs to the previous step', () => {
    const { room } = playing();
    const seen = step(room);
    room.hostCommand({ type: 'game', action: { type: 'next' } }, seen);
    expect(tap(room, 'a', 'tap', seen)).toMatchObject({ ok: false, stale: true });
    expect(mine(room, 'a')).toBe(0);
  });

  it('undoes everything when the game rejects an action or has a bug', () => {
    const { room } = playing();
    expect(tap(room, 'a', 'illegal')).toMatchObject({ ok: false, error: { en: 'No.' } });
    expect(tap(room, 'a', 'crash').ok).toBe(false);
    expect(mine(room, 'a')).toBe(0);
    expect(tap(room, 'a').ok).toBe(true);
  });

  it('only takes taps from people who joined, during a game that runs', () => {
    const { room } = playing();
    expect(tap(room, 'stranger').ok).toBe(false);
    room.hostCommand({ type: 'game', action: { type: 'end' } }, step(room));
    expect(tap(room, 'a').ok).toBe(false);
    expect(room.view('tv', null)).toMatchObject({ stage: 'over', timer: null });
    expect(room.view('tv', null).game).not.toBeNull();
  });
});

describe('the clock', () => {
  it('runs out once', () => {
    const { room } = playing();
    vi.advanceTimersByTime(9_999);
    expect(timeouts(room)).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(timeouts(room)).toBe(1);
  });

  it('stands still while paused and carries on from there', () => {
    const { room } = playing();
    vi.advanceTimersByTime(6_000);
    room.hostCommand({ type: 'pause' }, step(room));
    room.hostCommand({ type: 'pause' }, step(room));
    vi.advanceTimersByTime(60_000);
    expect(timeouts(room)).toBe(0);
    expect(tap(room, 'a').ok).toBe(false);
    room.hostCommand({ type: 'resume' }, step(room));
    vi.advanceTimersByTime(3_999);
    expect(timeouts(room)).toBe(0);
    vi.advanceTimersByTime(1);
    expect(timeouts(room)).toBe(1);
  });

  it('can be given more time, also while paused', () => {
    const { room } = playing();
    room.hostCommand({ type: 'addTime' }, step(room));
    room.hostCommand({ type: 'pause' }, step(room));
    room.hostCommand({ type: 'addTime' }, step(room));
    room.hostCommand({ type: 'resume' }, step(room));
    vi.advanceTimersByTime(39_999);
    expect(timeouts(room)).toBe(0);
    vi.advanceTimersByTime(1);
    expect(timeouts(room)).toBe(1);
  });

  it('stops, and leaves the host in charge, if the game fails when time runs out', () => {
    const { room } = playing();
    room.hostCommand({ type: 'game', action: { type: 'trap' } }, step(room));
    vi.advanceTimersByTime(60_000);
    expect(room.view('host', null)).toMatchObject({ stage: 'playing', timer: null });
    expect(room.hostCommand({ type: 'game', action: { type: 'next' } }, step(room)).ok).toBe(true);
  });

  it('is gone after returning to the lobby', () => {
    const { room } = playing();
    room.hostCommand({ type: 'lobby' }, step(room));
    vi.advanceTimersByTime(60_000);
    expect(room.view('tv', null)).toMatchObject({ stage: 'lobby', game: null });
    expect(names(room)).toEqual(['Alma', 'Birk']);
  });
});

describe('restarts', () => {
  it('carries on with the same players, points and clock', () => {
    const { room, store } = playing();
    tap(room, 'a');
    room.close();
    const again = makeRoom({ store }).room;
    expect(mine(again, 'a')).toBe(1);
    expect(step(again)).toBe(step(room));
    vi.advanceTimersByTime(10_000);
    expect(timeouts(again)).toBe(1);
  });

  it('gives phones time to reconnect if the clock ran out while the server was down', () => {
    const { room, store } = playing();
    room.close();
    vi.advanceTimersByTime(60_000);
    const again = makeRoom({ store }).room;
    vi.advanceTimersByTime(9_999);
    expect(timeouts(again)).toBe(0);
    vi.advanceTimersByTime(1);
    expect(timeouts(again)).toBe(1);
  });

  it('stays paused', () => {
    const { room, store } = playing();
    room.hostCommand({ type: 'pause' }, step(room));
    room.close();
    const again = makeRoom({ store }).room;
    vi.advanceTimersByTime(60_000);
    expect(again.view('tv', null)).toMatchObject({ paused: true, timer: { endsAt: null, leftMs: 10_000 } });
  });

  it('falls back to the lobby if the saved game was removed', () => {
    const { room, store } = playing();
    room.close();
    const again = makeRoom({ store, games: [{ ...toy, id: 'other' }] }).room;
    expect(again.view('tv', null).stage).toBe('lobby');
    expect(names(again)).toEqual(['Alma', 'Birk']);
  });

  it('keeps going when saving fails', () => {
    const { room } = makeRoom({ store: { load: () => null, save: () => { throw new Error('disk full'); } } });
    expect(room.join('a', 'Alma').ok).toBe(true);
  });
});

it('never sends secrets to the TV or a phone, or a device id to anyone', () => {
  const { room } = makeRoom();
  room.join('device-of-alma', 'Alma');
  room.hostCommand({ type: 'start', gameId: 'toy' }, step(room));
  const seen = [room.view('tv', null), room.view('phone', 'device-of-alma'), room.view('phone', 'stranger')];
  for (const view of seen) expect(JSON.stringify(view)).not.toMatch(/s3cret/);
  for (const view of [...seen, room.view('host', null)]) expect(JSON.stringify(view)).not.toMatch(/device-of-alma/);
  expect(room.view('phone', 'stranger').game).toBeNull();
});
