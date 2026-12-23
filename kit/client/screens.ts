import type { ComponentType } from 'react';
import type { Action, Player } from '../contract.ts';

export interface PhoneProps<View> {
  view: View;
  me: Player;
  players: Player[];
  /** Sends an action. False if it was turned down: the kit has already said why. */
  act: (action: Action) => Promise<boolean>;
}
export interface TvProps<View> {
  view: View;
  players: Player[];
}
export interface HostProps<View> {
  view: View;
  players: Player[];
}

/** What one game draws. The kit draws the lobby, the clock and the host's buttons. */
export interface GameScreens {
  Phone: ComponentType<PhoneProps<any>>;
  Tv: ComponentType<TvProps<any>>;
  Host?: ComponentType<HostProps<any>>;
}
