import { useState } from 'react';
import type { RoomView } from '../contract.ts';
import { screens } from '../../games/views.ts';
import type { Connection } from './connection.ts';
import { useText, words } from './language.ts';
import { Clock, Guard } from './parts.tsx';

type Props = { view: RoomView; connection: Connection };

export function Phone({ view, connection }: Props) {
  const { t } = useText();
  const { send } = connection;
  const { me } = view;
  if (!me) return <Join view={view} connection={connection} />;

  const Game = view.gameId ? screens[view.gameId]?.Phone : undefined;
  return (
    <>
      <Clock view={view} offset={connection.clockOffset} />
      {Game && view.game ? (
        <Guard key={view.step}>
          <Game view={view.game} me={me} players={view.players} act={(action) => send('act', action, view.step)} />
        </Guard>
      ) : (
        <section className="center">
          <p>{t(words.youAreIn)}</p>
          <p className="huge">{me.name}</p>
          <p>{t(words.waitForHost)}</p>
        </section>
      )}
      <footer>
        {me.name}{' '}
        <button className="link" onClick={() => window.confirm(t(words.confirmLeave)) && void send('leave')}>
          {t(words.notYou)}
        </button>
      </footer>
    </>
  );
}

function Join({ view, connection: { send } }: Props) {
  const { t } = useText();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const join = async (chosen: string, takeOver = false) => {
    setBusy(true);
    await send('join', chosen, takeOver);
    setBusy(false);
  };

  if (view.guests) {
    return (
      <section>
        <h1>{view.partyName}</h1>
        <p>{t(words.pickName)}</p>
        <ul className="pick">
          {view.guests.map((guest) => (
            <li key={guest.name}>
              <button
                disabled={busy}
                className={guest.taken ? 'taken' : ''}
                onClick={() => (!guest.taken || window.confirm(t(words.takeOver))) && void join(guest.name, guest.taken)}
              >
                {guest.taken && '✓ '}{guest.name}
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section>
      <h1>{view.partyName}</h1>
      <form onSubmit={(event) => { event.preventDefault(); void join(name); }}>
        <label>
          {t(words.yourName)}
          <input value={name} maxLength={20} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary" disabled={busy || !name.trim()}>{t(words.join)}</button>
      </form>
    </section>
  );
}
