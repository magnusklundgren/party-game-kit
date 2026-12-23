import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import type { Ack, RoomView } from '../kit/contract.ts';
import { createPartyServer } from '../kit/server/server.ts';
import { makeRoom } from './toy.ts';

const TOKEN = 'the-host-token-1234';
const device = (n: number) => n.toString(16).padStart(32, '0');
let party: Awaited<ReturnType<typeof createPartyServer>>;
let sockets: Socket[] = [];

beforeEach(async () => {
  party = await createPartyServer({ room: makeRoom().room, hostToken: TOKEN });
  await new Promise<void>((done) => party.server.listen(0, done));
});
afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  await party.close();
});

function open(auth: object) {
  const { port } = party.server.address() as AddressInfo;
  const socket = io(`http://localhost:${port}`, { auth, transports: ['websocket'], forceNew: true, reconnection: false });
  sockets.push(socket);
  const client = {
    socket,
    view: null as RoomView | null,
    refused: '',
    send: (event: string, ...args: unknown[]) => socket.timeout(2000).emitWithAck(event, ...args) as Promise<Ack>,
  };
  socket.on('view', (view: RoomView) => void (client.view = view));
  socket.on('connect_error', (error) => void (client.refused = error.message));
  return client;
}

it('plays from lobby to first tap across host, TV and phone', async () => {
  const host = open({ role: 'host', token: TOKEN });
  const tv = open({ role: 'tv' });
  const phone = open({ role: 'phone', device: device(1) });
  await vi.waitFor(() => expect(host.view && tv.view && phone.view).toBeTruthy());

  expect(await phone.send('join', 'Alma', false)).toEqual({ ok: true });
  await vi.waitFor(() => expect(tv.view?.players).toMatchObject([{ name: 'Alma', online: true }]));
  expect(await host.send('host', { type: 'start', gameId: 'toy' }, host.view!.step)).toEqual({ ok: true });
  await vi.waitFor(() => expect(phone.view?.stage).toBe('playing'));
  expect(await phone.send('act', { type: 'tap' }, phone.view!.step)).toEqual({ ok: true });
  await vi.waitFor(() => expect(phone.view?.game).toEqual({ mine: 1 }));

  phone.socket.close();
  await vi.waitFor(() => expect(tv.view?.players[0]?.online).toBe(false));
  const back = open({ role: 'phone', device: device(1) });
  await vi.waitFor(() => expect(back.view?.game).toEqual({ mine: 1 }));
});

it('keeps the host remote for the host', async () => {
  for (const token of [undefined, '', 'wrong', { length: 19 }]) {
    const fake = open({ role: 'host', token });
    await vi.waitFor(() => expect(fake.refused).toBe('host-token'));
  }
  // A phone or a TV that sends host commands gets no answer, and nothing happens.
  const phone = open({ role: 'phone', device: device(2) });
  const tv = open({ role: 'tv' });
  await phone.send('join', 'Birk', false);
  for (const client of [phone, tv]) {
    client.socket.emit('host', { type: 'start', gameId: 'toy' }, 0, () => {});
    await client.send('refresh');
    expect(client.view?.stage).toBe('lobby');
    expect(client.view?.host).toBeNull();
  }
});

it('survives malformed messages', async () => {
  const phone = open({ role: 'phone', device: device(3) });
  const host = open({ role: 'host', token: TOKEN });
  await vi.waitFor(() => expect(phone.view && host.view).toBeTruthy());
  for (const junk of [null, 7, 'x', [], {}, { type: 1 }, { type: 'game' }, { type: 'game', action: null }]) {
    phone.socket.emit('join', junk);
    phone.socket.emit('act', junk, junk);
    phone.socket.emit('act', junk);
    host.socket.emit('host', junk, junk);
  }
  expect(await phone.send('refresh')).toEqual({ ok: true });
  expect(await host.send('refresh')).toEqual({ ok: true });
  const bad = open({ role: 'phone', device: 'short' });
  await vi.waitFor(() => expect(bad.refused).toBe('device'));
});

it('handles sixty phones tapping at once', async () => {
  const phones = Array.from({ length: 60 }, (_, i) => open({ role: 'phone', device: device(100 + i) }));
  const host = open({ role: 'host', token: TOKEN });
  await Promise.all(phones.map((p, i) => p.send('join', `Guest ${i}`, false)));
  await vi.waitFor(() => expect(host.view?.players).toHaveLength(60));
  await host.send('host', { type: 'start', gameId: 'toy' }, host.view!.step);
  await vi.waitFor(() => expect(phones.every((p) => p.view?.stage === 'playing')).toBe(true));
  const acks = await Promise.all(phones.map((p) => p.send('act', { type: 'tap' }, p.view!.step)));
  expect(acks.every((ack) => ack.ok)).toBe(true);
  await vi.waitFor(() => expect(phones.every((p) => (p.view?.game as { mine: number }).mine === 1)).toBe(true));
});
