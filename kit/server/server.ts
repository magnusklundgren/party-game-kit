import { createHash, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import type { Ack, Action, HostCommand, Role } from '../contract.ts';
import type { Room } from './room.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
/** Many taps arrive at once. Send the result once instead of once per tap. */
const BROADCAST_DELAY_MS = 40;

export interface ServerOptions {
  room: Room;
  hostToken: string;
  /** Serve the client through Vite with live reload, instead of from dist/. */
  dev?: boolean;
}

export async function createPartyServer({ room, hostToken, dev = false }: ServerOptions) {
  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 16_000, pingInterval: 10_000, pingTimeout: 10_000 });
  attachRoom(io, room, hostToken);

  app.get('/healthz', (_req, res) => void res.json({ ok: true }));
  let closeVite = async () => {};
  if (dev) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      root: ROOT,
      appType: 'spa',
      server: { middlewareMode: true, hmr: { server }, allowedHosts: true },
    });
    closeVite = () => vite.close();
    app.use(vite.middlewares);
  } else {
    const dist = path.join(ROOT, 'dist');
    app.use(express.static(dist));
    app.get(['/', '/tv', '/host'], (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  return {
    server,
    async close() {
      room.close();
      await closeVite();
      await io.close();
    },
  };
}

function attachRoom(io: Server, room: Room, hostToken: string): void {
  const send = (socket: Socket) => {
    const { role, device } = socket.data as { role: Role; device: string | null };
    try {
      socket.emit('view', room.view(role, device));
    } catch (error) {
      console.error(`Bug: could not make the ${role} view.`, error);
    }
  };

  let pending: ReturnType<typeof setTimeout> | undefined;
  room.onChange(() => {
    pending ??= setTimeout(() => {
      pending = undefined;
      for (const socket of io.sockets.sockets.values()) send(socket);
    }, BROADCAST_DELAY_MS);
  });

  io.use((socket, next) => {
    const { role, device, token } = socket.handshake.auth as Record<string, unknown>;
    if (role === 'host') {
      if (!sameSecret(token, hostToken)) return next(new Error('host-token'));
      socket.data = { role, device: null };
    } else if (role === 'tv') {
      socket.data = { role, device: null };
    } else {
      if (typeof device !== 'string' || !/^[0-9a-f]{32}$/.test(device)) return next(new Error('device'));
      socket.data = { role: 'phone', device };
    }
    next();
  });

  io.on('connection', (socket) => {
    const { role, device } = socket.data as { role: Role; device: string | null };

    socket.on('refresh', (reply: unknown) => {
      send(socket);
      answer(reply, { ok: true });
    });

    if (role === 'phone' && device) {
      room.connect(device);
      socket.on('disconnect', () => room.disconnect(device));
      socket.on('join', (name: unknown, takeOver: unknown, reply: unknown) =>
        answer(reply, room.join(device, name, takeOver === true)));
      socket.on('leave', (reply: unknown) => answer(reply, room.leave(device)));
      socket.on('act', (action: unknown, step: unknown, reply: unknown) => {
        if (isAction(action)) answer(reply, room.playerAction(device, action, Number(step)));
      });
    }
    if (role === 'host') {
      socket.on('host', (command: unknown, step: unknown, reply: unknown) => {
        if (!isAction(command)) return;
        if (command.type === 'game' && !isAction(command.action)) return;
        answer(reply, room.hostCommand(command as unknown as HostCommand, Number(step)));
      });
    }
    send(socket);
  });
}

function isAction(value: unknown): value is Action {
  return typeof value === 'object' && value !== null && typeof (value as Action).type === 'string';
}

function answer(reply: unknown, ack: Ack): void {
  if (typeof reply === 'function') reply(ack);
}

function sameSecret(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
