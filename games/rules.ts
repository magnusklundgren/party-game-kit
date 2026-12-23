// The server's list of games. Add a game here and in views.ts.
import type { GameRules } from '../kit/contract.ts';
import { closest } from './closest/rules.ts';

export const games: GameRules[] = [closest];
