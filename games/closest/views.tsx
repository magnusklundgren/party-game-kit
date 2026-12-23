import { useState } from 'react';
import { useText } from '../../kit/client/language.ts';
import { Names } from '../../kit/client/parts.tsx';
import type { HostProps, PhoneProps, TvProps } from '../../kit/client/screens.ts';
import type { HostView, PhoneView, StandingRow, TvView } from './rules.ts';

function useWords() {
  const { t, number } = useText();
  return {
    t, number,
    round: (v: { round: number; rounds: number }) =>
      t({ en: `Question ${v.round} of ${v.rounds}`, da: `Spørgsmål ${v.round} af ${v.rounds}` }),
    points: (n: number) =>
      t({ en: `${n} ${n === 1 ? 'point' : 'points'}`, da: `${n} point` }),
  };
}

/* ------------------------------------------------------------------ phone */

export function Phone({ view, act }: PhoneProps<PhoneView>) {
  const { t, number, round, points } = useWords();
  if (view.phase === 'final') {
    return (
      <section className="center">
        <p>{t({ en: 'You finished', da: 'Du sluttede som' })}</p>
        <p className="huge">{t({ en: `no. ${view.rank}`, da: `nr. ${view.rank}` })}</p>
        <p>{points(view.total)}</p>
      </section>
    );
  }
  return (
    <section>
      <p className="quiet">{round(view)}</p>
      <h1>{t(view.question)}</h1>
      {view.phase === 'guess' ? (
        // A new question gets a new form, so an old draft never carries over.
        <GuessForm key={view.round} guess={view.guess} unit={t(view.unit)} act={act} />
      ) : (
        <div className="center">
          <p>{t({ en: 'The answer is', da: 'Svaret er' })}</p>
          <p className="huge">{number(view.answer ?? 0)}</p>
          <p>
            {view.guess === null
              ? t({ en: 'You didn’t guess this time.', da: 'Du gættede ikke denne gang.' })
              : t({
                  en: `You guessed ${number(view.guess)} and got ${points(view.points)}.`,
                  da: `Du gættede ${number(view.guess)} og fik ${points(view.points)}.`,
                })}
          </p>
          <p className="quiet">{t({ en: `${points(view.total)} in all`, da: `${points(view.total)} i alt` })}</p>
        </div>
      )}
    </section>
  );
}

function GuessForm({ guess, unit, act }: { guess: number | null; unit: string; act: PhoneProps<PhoneView>['act'] }) {
  const { t, number } = useWords();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  // Accept 10.080, 10,080 and 10 080, but not 1.5: that must not turn into 15.
  const typed = draft.trim();
  const digits = typed.replace(/[\s.,]/g, '');
  const valid = /^-?(\d+|\d{1,3}([\s.,]\d{3})+)$/.test(typed) && digits.length <= 12;

  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (!valid || busy) return;
      setBusy(true);
      if (await act({ type: 'guess', value: Number(digits) })) setDraft('');
      setBusy(false);
    }}>
      <label>
        {t({ en: 'Your guess', da: 'Dit gæt' })}{unit && ` (${unit})`}
        <input inputMode="numeric" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <button className="primary" disabled={!valid || busy}>
        {guess === null ? t({ en: 'Send guess', da: 'Send gæt' }) : t({ en: 'Change guess', da: 'Ret gæt' })}
      </button>
      {guess !== null && (
        <p className="good" role="status">
          {t({
            en: `You guessed ${number(guess)}. You can change it until time is up.`,
            da: `Du har gættet ${number(guess)}. Du kan rette det, til tiden er gået.`,
          })}
        </p>
      )}
    </form>
  );
}

/* --------------------------------------------------------------------- tv */

export function Tv({ view, players }: TvProps<TvView>) {
  const { t, number, round } = useWords();
  if (view.phase === 'final') {
    const winners = view.standings.filter((row) => row.rank === 1).map((row) => row.name);
    return (
      <div className="tv-split">
        <div>
          <p className="quiet">
            {winners.length > 1 ? t({ en: 'The winners are', da: 'Vinderne er' }) : t({ en: 'The winner is', da: 'Vinderen er' })}
          </p>
          <p className="huge">{winners.join(' & ')}</p>
        </div>
        <Standings rows={view.standings} />
      </div>
    );
  }
  if (view.phase === 'guess') {
    const guessed = new Set(view.guessed);
    return (
      <div>
        <p className="quiet">{round(view)}</p>
        <h1>{t(view.question)}</h1>
        <p>{t({
          en: `${guessed.size} of ${players.length} have guessed`,
          da: `${guessed.size} af ${players.length} har gættet`,
        })}</p>
        <Names players={players} done={(p) => guessed.has(p.id)} tick />
      </div>
    );
  }
  return (
    <div className="tv-split">
      <div>
        <p className="quiet">{t(view.question)}</p>
        <p className="huge">{number(view.answer)} <small>{t(view.unit)}</small></p>
        <ol className="rows">
          {view.results.slice(0, 6).map((row) => (
            <li key={row.id} className={row.points ? 'done' : ''}>
              <span>{row.name}</span><span>{number(row.guess)}</span><b>{row.points ? `+${row.points}` : ''}</b>
            </li>
          ))}
        </ol>
        {view.results.length === 0 && <p>{t({ en: 'Nobody guessed.', da: 'Ingen gættede.' })}</p>}
      </div>
      <Standings rows={view.standings} />
    </div>
  );
}

function Standings({ rows }: { rows: StandingRow[] }) {
  const { t } = useWords();
  return (
    <div>
      <h2>{t({ en: 'Standings', da: 'Stillingen' })}</h2>
      <ol className="rows">
        {rows.slice(0, 8).map((row) => (
          <li key={row.id}><span>{row.rank}. {row.name}</span><b>{row.total}</b></li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------- host */

export function Host({ view }: HostProps<HostView>) {
  const { t, number, round } = useWords();
  return (
    <div>
      <p className="quiet">{round(view)}</p>
      <h2>{t(view.question)}</h2>
      <p>{t({ en: 'Answer', da: 'Svar' })}: <b>{number(view.answer)}</b></p>
      {view.phase === 'guess' && (
        <p>{t({
          en: `${view.guessed} of ${view.players} have guessed`,
          da: `${view.guessed} af ${view.players} har gættet`,
        })}</p>
      )}
    </div>
  );
}
