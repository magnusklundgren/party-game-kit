import { useState } from 'react';
import type { HostCommand, RoomView } from '../contract.ts';
import { screens } from '../../games/views.ts';
import type { Connection } from './connection.ts';
import { confirmRemove, needsPlayers, useText, words } from './language.ts';
import { Clock, Guard } from './parts.tsx';

export function Host({ view, connection }: { view: RoomView; connection: Connection }) {
  const { t } = useText();
  const [busy, setBusy] = useState(false);
  const run = async (command: HostCommand) => {
    setBusy(true);
    await connection.send('host', command, view.step);
    setBusy(false);
  };
  const Game = view.gameId ? screens[view.gameId]?.Host : undefined;

  return (
    <>
      <header><span>{t(words.host)}</span><span>{t(view.gameTitle ?? words.lobby)}</span></header>
      <Clock view={view} offset={connection.clockOffset} />
      {Game && view.game != null && (
        <Guard key={view.step}><Game view={view.game} players={view.players} /></Guard>
      )}

      {view.stage === 'lobby' && (
        <section>
          <h2>{t(words.chooseGame)}</h2>
          {view.host?.games.map((game) => {
            const enough = view.players.length >= game.minPlayers;
            return (
              <button key={game.id} className="primary" disabled={busy || !enough} onClick={() => void run({ type: 'start', gameId: game.id })}>
                {t(game.title)}{!enough && ` (${t(needsPlayers(game.minPlayers))})`}
              </button>
            );
          })}
        </section>
      )}
      {view.stage === 'playing' && (
        <section>
          {view.paused
            ? <button className="primary" disabled={busy} onClick={() => void run({ type: 'resume' })}>{t(words.resume)}</button>
            : view.host?.buttons.map((button) => (
                <button
                  key={button.action.type + button.label.en}
                  className="primary"
                  disabled={busy}
                  onClick={() => (!button.confirm || window.confirm(t(button.confirm))) && void run({ type: 'game', action: button.action })}
                >
                  {t(button.label)}
                </button>
              ))}
          <div className="row">
            {!view.paused && <button disabled={busy} onClick={() => void run({ type: 'pause' })}>{t(words.pause)}</button>}
            {view.timer && <button disabled={busy} onClick={() => void run({ type: 'addTime' })}>{t(words.addTime)}</button>}
            <button disabled={busy} onClick={() => window.confirm(t(words.confirmEnd)) && void run({ type: 'lobby' })}>{t(words.endGame)}</button>
          </div>
        </section>
      )}
      {view.stage === 'over' && (
        <section><button className="primary" disabled={busy} onClick={() => void run({ type: 'lobby' })}>{t(words.toLobby)}</button></section>
      )}

      <section>
        <h2>{t(words.players)} ({view.players.length})</h2>
        <ul className="people">
          {view.players.map((p) => (
            <li key={p.id}>
              <span>{p.name} {!p.online && <small>{t(words.offlineTag)}</small>}</span>
              <button className="link" disabled={busy} onClick={() => void run({ type: 'release', playerId: p.id })}>{t(words.release)}</button>
              <button className="link" disabled={busy} onClick={() => window.confirm(t(confirmRemove(p.name))) && void run({ type: 'remove', playerId: p.id })}>{t(words.remove)}</button>
            </li>
          ))}
        </ul>
        {view.players.length > 0 && <p className="quiet">{t(words.releaseHelp)}</p>}
      </section>
    </>
  );
}
