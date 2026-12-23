import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, Role, RoomView, Text } from '../contract.ts';
import { words } from './language.ts';

export interface Connection {
  view: RoomView | null;
  connected: boolean;
  /** The server turned this browser away, e.g. a wrong host link. */
  refused: boolean;
  /** Server clock minus this device's clock. */
  clockOffset: number;
  /** The last thing that was turned down. Clears itself. */
  notice: Text | null;
  send: (event: string, ...args: unknown[]) => Promise<boolean>;
}

export function useConnection(role: Role): Connection {
  const [view, setView] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [refused, setRefused] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [notice, setNotice] = useState<Text | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
      auth: role === 'phone' ? { role, device: deviceId() } : role === 'host' ? { role, token: hostToken() } : { role },
      reconnectionDelay: 400,
      reconnectionDelayMax: 3000,
    });
    socketRef.current = socket;
    socket.on('connect', () => { setConnected(true); setRefused(false); });
    socket.on('disconnect', () => setConnected(false));
    // `active` is false when the server said no, and true when it can't be reached.
    socket.on('connect_error', () => { if (!socket.active) setRefused(true); });
    socket.on('view', (next: RoomView) => {
      setClockOffset(next.now - Date.now());
      setView(next);
    });

    // A phone that slept may hold a dead connection without knowing it.
    const onWake = () => {
      if (document.visibilityState !== 'visible') return;
      if (!socket.connected) return void socket.connect();
      socket.timeout(2000).emit('refresh', (error: Error | null) => {
        if (error) socket.disconnect().connect();
      });
    };
    document.addEventListener('visibilitychange', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      socket.close();
    };
  }, [role]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback(async (event: string, ...args: unknown[]) => {
    try {
      const ack = (await socketRef.current!.timeout(5000).emitWithAck(event, ...args)) as Ack;
      if (ack.ok) setNotice(null);
      // A stale tap is nearly always a double tap: the host needs no message about it.
      else if (!(ack.stale && role === 'host')) setNotice(ack.error);
      return ack.ok;
    } catch {
      setNotice(words.noAnswer);
      return false;
    }
  }, [role]);

  return { view, connected, refused, clockOffset, notice, send };
}

/** This phone's secret. Whoever holds it is the player, so it is never shown. */
function deviceId(): string {
  const saved = read('party-device');
  if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
  // Not crypto.randomUUID(): browsers hide it on plain http, which is what a
  // party on the home network uses.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  write('party-device', id);
  return id;
}

/** Comes after the # in the host link, which browsers don't send to the server. */
function hostToken(): string {
  const fromLink = window.location.hash.slice(1);
  if (fromLink) {
    write('party-host', fromLink);
    window.history.replaceState(null, '', window.location.pathname);
  }
  return fromLink || read('party-host') || '';
}

// Storage throws in some private windows. The party then works until a reload.
const fallback = new Map<string, string>();
function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? fallback.get(key) ?? null;
  } catch {
    return fallback.get(key) ?? null;
  }
}
function write(key: string, value: string): void {
  fallback.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch { /* kept in memory */ }
}
