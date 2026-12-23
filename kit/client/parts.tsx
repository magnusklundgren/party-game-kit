import { Component, useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import type { Player, RoomView } from '../contract.ts';
import { useText, words } from './language.ts';

export function Clock({ view, offset }: { view: RoomView; offset: number }) {
  const { t } = useText();
  const { timer, paused } = view;
  const running = !!timer?.endsAt;
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => redraw((n) => n + 1), 200);
    return () => clearInterval(id);
  }, [running]);

  if (!timer) return paused ? <p className="clock">{t(words.paused)}</p> : null;
  const left = Math.max(0, timer.endsAt ? timer.endsAt - (Date.now() + offset) : timer.leftMs);
  return (
    <div className={`clock ${left <= 5000 && running ? 'urgent' : ''}`} role="timer">
      <span>{Math.ceil(left / 1000)}</span>
      <div className="bar"><div style={{ width: `${Math.min(100, (100 * left) / timer.totalMs)}%` }} /></div>
      {paused && <span>{t(words.paused)}</span>}
    </div>
  );
}

/** Everyone's name on the TV. The ones that are `done` light up. */
export function Names({ players, done, tick = false }: {
  players: Player[]; done: (player: Player) => boolean; tick?: boolean;
}) {
  return (
    <ul className={players.length > 24 ? 'names many' : 'names'}>
      {players.map((p) => <li key={p.id} className={done(p) ? 'done' : ''}>{tick && done(p) && '✓ '}{p.name}</li>)}
    </ul>
  );
}

export function Qr({ url }: { url: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let current = true;
    QRCode.toDataURL(url, { margin: 2, width: 640 }).then((data) => current && setSrc(data), () => {});
    return () => { current = false; };
  }, [url]);
  return src ? <img className="qr" src={src} alt={url} /> : <div className="qr" />;
}

/**
 * A bug in one game screen must not take the clock and the host's buttons with it.
 * Give it the step as its key, so the next step gets a fresh try.
 */
export class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <Crashed /> : this.props.children;
  }
}

function Crashed() {
  const { t } = useText();
  return <p className="notice">{t(words.crashed)}</p>;
}
