import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import type { Role } from '../contract.ts';
import { useConnection } from './connection.ts';
import { Host } from './Host.tsx';
import { Language, words } from './language.ts';
import { Phone } from './Phone.tsx';
import { Tv } from './Tv.tsx';
import './style.css';

const pages = { phone: Phone, tv: Tv, host: Host };
const role: Role = { '/tv': 'tv', '/host': 'host' }[window.location.pathname.replace(/\/$/, '')] as Role ?? 'phone';

function App() {
  const connection = useConnection(role);
  const { view, connected, refused, notice } = connection;
  // Before the first view the party's language is unknown, so use the browser's.
  const lang = view?.lang ?? (navigator.language.startsWith('da') ? 'da' : 'en');
  const Page = pages[role];

  useEffect(() => {
    document.documentElement.lang = lang;
    if (view) document.title = view.partyName;
  }, [lang, view?.partyName]);

  return (
    <Language.Provider value={lang}>
      <main className={role}>
        {view && !connected && !refused && <p className="notice" role="alert">{words.offline[lang]}</p>}
        {notice && <p className="notice" role="alert">{notice[lang]}</p>}
        {refused ? <p className="center">{words.badHostLink[lang]}</p>
          : view ? <Page view={view} connection={connection} />
          : <p className="center">{words.connecting[lang]}</p>}
      </main>
    </Language.Provider>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
