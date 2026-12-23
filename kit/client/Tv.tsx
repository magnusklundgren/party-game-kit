import type { RoomView } from '../contract.ts';
import { screens } from '../../games/views.ts';
import type { Connection } from './connection.ts';
import { useText, words } from './language.ts';
import { Clock, Guard, Names, Qr } from './parts.tsx';

export function Tv({ view, connection }: { view: RoomView; connection: Connection }) {
  const { t } = useText();
  const Game = view.gameId ? screens[view.gameId]?.Tv : undefined;
  const address = view.joinUrl.replace(/^https?:\/\//, '');

  if (Game && view.game) {
    return (
      <>
        <header>
          <span>{view.gameTitle && t(view.gameTitle)}</span>
          <span>{address}</span>
        </header>
        <Guard key={view.step}><Game view={view.game} players={view.players} /></Guard>
        <Clock view={view} offset={connection.clockOffset} />
      </>
    );
  }
  return (
    <div className="tv-split lobby">
      <div>
        <h1>{view.partyName}</h1>
        {view.players.length === 0 && <p>{t(words.nobodyYet)}</p>}
        <Names players={view.players} done={(p) => p.online} />
      </div>
      <div className="center">
        <Qr url={view.joinUrl} />
        <p>{t(words.scan)}</p>
        <p className="quiet">{address}</p>
      </div>
    </div>
  );
}
