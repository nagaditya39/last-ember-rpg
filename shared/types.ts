/** Types shared by the engine, the server and the clients. Everything here is safe to send to a browser. */

export type Phase = 'lobby' | 'demo' | 'ready' | 'play' | 'ended';

/** [id, name, team (-1 none), hold, fixed, connected, absent] */
export type PlayerRow = [string, string, number, number, 0 | 1, 0 | 1, 0 | 1];
export const ROW = { id: 0, name: 1, team: 2, hold: 3, fixed: 4, connected: 5, absent: 6 } as const;

/** A marketplace listing: [player id, badge held, badge needed]. Only players who entered the marketplace appear. */
export type ListingRow = [string, number, number];
export const LIST = { id: 0, hold: 1, need: 2 } as const;

export interface TeamInfo {
  id: number;
  name: string;
  color: string;
  size: number;
  fixed: number;
  keys: number;
  /** ms epoch when the floor opened, 0 if not yet */
  openedAt: number;
  /** finishing slot (1 = first), 0 if not yet */
  slot: number;
  helps: number;
}

export interface SpareInfo {
  id: string;
  badge: number;
}

/** Public state, the same for everyone. Players, host and board all get this. */
export interface World {
  phase: Phase;
  /** server clock, ms epoch, so clients can correct their timers */
  now: number;
  demoEndsAt: number;
  playStartedAt: number;
  playEndsAt: number;
  keysAt: number;
  keysReleased: boolean;
  /** strict swaps (both must get their badge) until this time, relaxed after. 0 when not playing. */
  relaxAt: number;
  /** true once relaxed swaps are on (one of the two getting their badge is enough) */
  relaxed: boolean;
  /** players who joined (not counting late spectators) */
  count: number;
  connected: number;
  spectators: number;
  /** how many badge types are in this round */
  badgeCount: number;
  players: PlayerRow[];
  teams: TeamInfo[];
  spares: SpareInfo[];
  /** the marketplace: only players who entered it */
  listings: ListingRow[];
  /** preview of the team split for the host while in the lobby */
  plan: { teams: number; sizes: number[]; warning?: string };
}

/** A swap someone else started that you entered the code for. You confirm or decline it. */
export interface IncomingRequest {
  id: string;
  fromId: string;
  fromName: string;
  fromTeam: string;
  /** badge you would give (your current one) */
  give: number;
  /** badge you would get */
  get: number;
  fixesYou: boolean;
  fixesThem: boolean;
  expiresAt: number;
}

/** A swap you started. Share `code` with the person you met. */
export interface OutgoingRequest {
  id: string;
  code: string;
  /** true once the other person entered the code and is deciding */
  locked: boolean;
  toId: string;
  toName: string;
  give: number;
  /** badge you would get, -1 until someone enters the code */
  get: number;
  fixesYou: boolean;
  fixesThem: boolean;
  expiresAt: number;
}

/** Private state for one player. */
export interface Me {
  id: string;
  name: string;
  team: number;
  teamName: string;
  teamColor: string;
  hold: number;
  need: number;
  fixed: boolean;
  absent: boolean;
  spectator: boolean;
  helps: number;
  /** your marketplace listing, or null if you have not entered it */
  listed: { hold: number; need: number } | null;
  incoming: IncomingRequest[];
  outgoing: OutgoingRequest | null;
}

export interface BoardTeam {
  id: number;
  name: string;
  color: string;
  size: number;
  fixed: number;
  pct: number;
  openedAt: number;
  slot: number;
  helps: number;
}

export interface TickerItem {
  t: number;
  text: string;
  kind: 'open' | 'lead' | 'keys' | 'info';
}

export interface BoardView {
  phase: Phase;
  now: number;
  demoEndsAt: number;
  playStartedAt: number;
  playEndsAt: number;
  keysAt: number;
  keysReleased: boolean;
  relaxAt: number;
  relaxed: boolean;
  count: number;
  connected: number;
  fixedTotal: number;
  total: number;
  /** ranked: finished floors by slot, then by percent fixed */
  teams: BoardTeam[];
  /** current Best Neighbour team id, -1 if nobody has helped anyone yet */
  bestNeighbour: number;
  ticker: TickerItem[];
}

export type Toast = { text: string; kind: 'ok' | 'warn' | 'info' };
