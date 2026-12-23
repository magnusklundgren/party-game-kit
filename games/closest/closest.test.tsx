// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomView } from '../../kit/contract.ts';
import { Host } from '../../kit/client/Host.tsx';
import { Phone } from '../../kit/client/Phone.tsx';
import { Tv } from '../../kit/client/Tv.tsx';
import type { Connection } from '../../kit/client/connection.ts';
import { Room, type RoomState } from '../../kit/server/room.ts';
import { memoryStore } from '../../kit/server/store.ts';
import { questions } from './questions.ts';
import { closest, GUESS_MS, score, type HostView, type PhoneView, type TvView } from './rules.ts';

describe('score', () => {
  it('gives 3, 2, 1 and then nothing', () => {
    expect(score({ a: 101, b: 98, c: 110, d: 500 }, 100)).toEqual({ a: 3, b: 2, c: 1, d: 0 });
  });
  it('gives a bonus for an exact hit', () => {
    expect(score({ a: 100, b: 98 }, 100)).toEqual({ a: 5, b: 2 });
  });
  it('gives equally close guesses the same, and skips the places they used', () => {
    expect(score({ a: 99, b: 101, c: 90 }, 100)).toEqual({ a: 3, b: 3, c: 1 });
  });
  it('handles no guesses', () => expect(score({}, 100)).toEqual({}));
});

describe('a game', () => {
  let room: Room;
  const host = () => room.view('host', null);
  const press = () => room.hostCommand({ type: 'game', action: host().host!.buttons[0]!.action }, host().step);
  const guess = (device: string, value: unknown) => room.playerAction(device, { type: 'guess', value }, host().step);
  const answer = () => (host().game as HostView).answer;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    room = new Room({ games: [closest], store: memoryStore<RoomState>() });
    room.join('a', 'Alma');
    room.join('b', 'Birk');
    room.hostCommand({ type: 'start', gameId: 'closest' }, host().step);
  });
  afterEach(() => { room.close(); vi.useRealTimers(); cleanup(); });

  it('runs through every question once and finds the winner', () => {
    const asked = new Set<string>();
    for (let round = 0; round < questions.length; round++) {
      asked.add((host().game as HostView).question.en);
      guess('a', answer());
      guess('b', answer() + 5);
      press();
      press();
    }
    expect(asked.size).toBe(questions.length);
    expect(host().stage).toBe('over');
    expect((room.view('tv', null).game as TvView & { phase: 'final' }).standings).toMatchObject([
      { name: 'Alma', total: 5 * questions.length, rank: 1 },
      { name: 'Birk', total: 2 * questions.length, rank: 2 },
    ]);
  });

  it('shows the answer when time runs out, and pays out only once', () => {
    guess('a', answer());
    vi.advanceTimersByTime(GUESS_MS);
    expect(room.view('phone', 'a').game).toMatchObject({ phase: 'reveal', answer: answer(), points: 5, total: 5 });
    expect(guess('b', answer()).ok).toBe(false);
    vi.advanceTimersByTime(GUESS_MS * 3);
    expect(room.view('phone', 'a').game).toMatchObject({ total: 5 });
  });

  it('keeps the answer and other people’s guesses secret until then', () => {
    guess('a', 123_456);
    for (const view of [room.view('tv', null), room.view('phone', 'b')]) {
      expect(JSON.stringify(view)).not.toContain('123456');
    }
    expect((room.view('tv', null).game as TvView)).not.toHaveProperty('answer');
    expect((room.view('phone', 'a').game as PhoneView).answer).toBeNull();
  });

  it('refuses anything but a whole number, and lets a guess be changed', () => {
    for (const bad of ['5', 1.5, NaN, Infinity, 1e13, null, undefined, {}]) expect(guess('a', bad).ok).toBe(false);
    guess('a', 1);
    guess('a', 2);
    expect(room.view('phone', 'a').game).toMatchObject({ guess: 2 });
  });

  it('copes with people joining late and being removed', () => {
    guess('a', answer());
    room.join('c', 'Clara');
    guess('c', answer() + 1);
    room.hostCommand({ type: 'remove', playerId: room.view('phone', 'a').me!.id }, host().step);
    press();
    expect((room.view('tv', null).game as TvView & { phase: 'reveal' }).results.map((r) => r.name)).toEqual(['Clara']);
  });

  describe('on screen', () => {
    const connection = (send = vi.fn(async () => true)): Connection =>
      ({ view: null, connected: true, refused: false, clockOffset: 0, notice: null, send });
    const showAll = (check: (view: RoomView, ui: string) => void) => {
      for (const [ui, view] of [
        [Phone, room.view('phone', 'a')], [Tv, room.view('tv', null)], [Host, room.view('host', null)],
      ] as const) {
        const Page = ui;
        const { container, unmount } = render(<Page view={view} connection={connection()} />);
        check(view, container.textContent ?? '');
        unmount();
      }
    };

    it('draws every phase on the phone, the TV and the remote', () => {
      const draws = () => showAll((view, text) => {
        expect(text.length, view.role).toBeGreaterThan(10);
        expect(text).not.toContain('This screen failed');
      });
      draws();
      guess('a', 5);
      draws();
      press();
      draws();
      while (host().stage === 'playing') press();
      draws();
      room.hostCommand({ type: 'lobby' }, host().step);
      draws();
    });

    it.each(['1.5', '1,5', '12.34', 'ten', '-', '1234567890123'])('does not send %s', (value) => {
      render(<Phone view={room.view('phone', 'a')} connection={connection()} />);
      fireEvent.change(screen.getByRole('textbox'), { target: { value } });
      expect((screen.getByRole('button', { name: 'Send guess' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('sends the typed guess with the step it belongs to', async () => {
      vi.useRealTimers();
      const send = vi.fn(async () => true);
      const view = room.view('phone', 'a');
      render(<Phone view={view} connection={connection(send)} />);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '10.080' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send guess' }));
      await waitFor(() => expect(send).toHaveBeenCalledWith('act', { type: 'guess', value: 10_080 }, view.step));
    });
  });
});
