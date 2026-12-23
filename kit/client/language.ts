import { createContext, useContext } from 'react';
import type { Lang, Text } from '../contract.ts';

export const Language = createContext<Lang>('en');

export function useText() {
  const lang = useContext(Language);
  return {
    lang,
    t: (text: Text) => text[lang],
    number: (n: number) => n.toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB', { useGrouping: Math.abs(n) >= 10_000 }),
  };
}

export const words = {
  connecting: { en: 'Connecting…', da: 'Forbinder…' },
  offline: { en: 'No connection. Trying again…', da: 'Ingen forbindelse. Prøver igen…' },
  noAnswer: { en: 'No answer from the server. Try again.', da: 'Intet svar fra serveren. Prøv igen.' },
  badHostLink: {
    en: 'This is not a valid host link. Use the one the server printed when it started.',
    da: 'Det er ikke et gyldigt værtslink. Brug det, serveren skrev, da den startede.',
  },
  crashed: { en: 'This screen failed. It comes back at the next step.', da: 'Skærmen fejlede. Den er tilbage ved næste trin.' },
  yourName: { en: 'Your name', da: 'Dit navn' },
  join: { en: 'Join', da: 'Vær med' },
  pickName: { en: 'Tap your name', da: 'Tryk på dit navn' },
  takeOver: {
    en: 'That name is in use on another phone. Is it you?',
    da: 'Navnet er i brug på en anden telefon. Er det dig?',
  },
  youAreIn: { en: 'You’re in', da: 'Du er med' },
  waitForHost: { en: 'The game starts soon. Watch the TV.', da: 'Spillet starter snart. Hold øje med tv’et.' },
  notYou: { en: 'Not you?', da: 'Ikke dig?' },
  confirmLeave: { en: 'Pick another name on this phone?', da: 'Vælg et andet navn på denne telefon?' },
  paused: { en: 'Paused', da: 'Pause' },
  scan: { en: 'Scan to join', da: 'Scan for at være med' },
  nobodyYet: { en: 'Nobody has joined yet.', da: 'Ingen er med endnu.' },
  host: { en: 'Host', da: 'Vært' },
  lobby: { en: 'Lobby', da: 'Lobby' },
  chooseGame: { en: 'Choose a game', da: 'Vælg et spil' },
  pause: { en: 'Pause', da: 'Pause' },
  resume: { en: 'Resume', da: 'Fortsæt' },
  addTime: { en: '+15 seconds', da: '+15 sekunder' },
  endGame: { en: 'End game', da: 'Afslut spil' },
  confirmEnd: { en: 'End the game and return to the lobby? The scores are lost.', da: 'Afslut spillet og gå til lobbyen? Pointene går tabt.' },
  toLobby: { en: 'Back to the lobby', da: 'Tilbage til lobbyen' },
  players: { en: 'Players', da: 'Spillere' },
  offlineTag: { en: 'offline', da: 'offline' },
  release: { en: 'Release', da: 'Frigiv' },
  releaseHelp: {
    en: 'Release a name when someone changes phone. They keep their points.',
    da: 'Frigiv et navn, når nogen skifter telefon. De beholder deres point.',
  },
  remove: { en: 'Remove', da: 'Fjern' },
} satisfies Record<string, Text>;

export const confirmRemove = (name: string): Text => ({ en: `Remove ${name}?`, da: `Fjern ${name}?` });
export const needsPlayers = (n: number): Text => ({ en: `Needs ${n} players`, da: `Kræver ${n} spillere` });
