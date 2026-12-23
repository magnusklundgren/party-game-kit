// The browser's list of screens, by game id. Rules stay out of here, because
// anything imported from this file ends up on the guests' phones.
import type { GameScreens } from '../kit/client/screens.ts';
import * as closest from './closest/views.tsx';

export const screens: Record<string, GameScreens> = {
  closest: { Phone: closest.Phone, Tv: closest.Tv, Host: closest.Host },
};
