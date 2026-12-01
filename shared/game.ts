/**
 * Move-In Day: the game engine for a whole event (all players, all teams).
 *
 * Pure TypeScript with no I/O. The server and the in-browser demo both drive it:
 *   - call join / setConnected / handle (player actions) / hostAction (host actions)
 *   - call tick() about once a second (timers, expiry, relaxed rule, Master Keys, game end)
 *   - call flush() every few hundred ms to push views out through the hooks
 *
 * Rules in one place:
 *   - Everyone holds one badge and needs a different one. A team opens its floor when
 *     every member holds the badge they need.
 *   - Swaps happen in person with a code. Player A taps Start a swap and gets a 4 character
 *     code. Player B, standing next to A, enters it, sees what they give and get, and confirms.
 *   - Strict rule first: a swap works only if BOTH players end up with the badge they need.
 *     After `relaxAfterSeconds` (default 10 minutes) the rule relaxes: ONE of the two getting
 *     their badge is enough. Fixed players never swap, so nobody is pushed backwards.
 *   - The Market is opt in. A player enters the marketplace by saying which badge they hold
 *     and which they need. Only those listings are shown.
 *   - Master Keys (released mid-game) let a team fix a stuck teammate. The teammate's old
 *     badge goes to the Spare shelf, where anyone who needs it can claim it.
 *   - Best Neighbour: the team that helped other teams most (swaps that left a player
 *     from another team with the badge they needed).
 */
import { BADGES, BADGE_COUNT, TEAM_COLORS } from './badges';
import { makeSetup, mulberry32, planTeams, shuffle } from './setup';
import type { BoardTeam, BoardView, IncomingRequest, ListingRow, Me, OutgoingRequest, Phase, PlayerRow, TeamInfo, TickerItem, Toast, World } from './types';

export interface Hooks {
  world(p: World): void;
  board(p: BoardView): void;
  me(pid: string, p: Me): void;
  toast(pid: string, t: Toast): void;
}

export interface GameOptions {
  now?: () => number;
  demoSeconds?: number;
  playSeconds?: number;
  keysAfterSeconds?: number;
  /** strict swaps until this many seconds into play, relaxed after */
  relaxAfterSeconds?: number;
  /** how long a started swap waits for someone to enter its code */
  codeSeconds?: number;
  /** how long the second person has to confirm after entering a code */
  confirmSeconds?: number;
  minTeam?: number;
  maxTeam?: number;
  targetTeam?: number;
  seed?: number;
}

export type Result = { ok: true } | { ok: false; error: string };
const OK: Result = { ok: true };
const fail = (error: string): Result => ({ ok: false, error });

/** No 0/O or 1/I, so codes are easy to read out loud. */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;
const MAX_WRONG_CODES = 5;
const CODE_LOCK_MS = 30_000;

export interface PlayerState {
  /** public id, safe to show to everyone */
  id: string;
  /** secret browser token, never sent to any client */
  token: string;
  name: string;
  connected: boolean;
  team: number;
  hold: number;
  need: number;
  fixed: boolean;
  fixedAt: number;
  absent: boolean;
  spectator: boolean;
  helps: number;
  joinedAt: number;
  /** wrong code attempts in a row */
  codeFails: number;
  /** ms epoch until which this player may not enter codes */
  codeLockUntil: number;
}

export interface TeamState {
  id: number;
  name: string;
  color: string;
  members: string[];
  keys: number;
  openedAt: number;
  slot: number;
  helps: number;
  helpsAt: number;
}

/** A swap in progress. `to` is empty until the other person enters the code. */
export interface RequestState {
  id: string;
  from: string;
  to: string;
  code: string;
  expiresAt: number;
}

export interface SpareState {
  id: string;
  badge: number;
}

export interface ListingState {
  hold: number;
  need: number;
  at: number;
}

const badgeName = (b: number) => BADGES[b]?.name ?? '?';

function cleanName(raw: unknown): string {
  // eslint-disable-next-line no-control-regex
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20) || 'Colleague';
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export class Game {
  phase: Phase = 'lobby';
  players = new Map<string, PlayerState>();
  teams: TeamState[] = [];
  spares: SpareState[] = [];
  requests = new Map<string, RequestState>();
  listings = new Map<string, ListingState>();
  ticker: TickerItem[] = [];
  demoEndsAt = 0;
  playStartedAt = 0;
  playEndsAt = 0;
  keysAt = 0;
  keysReleased = false;
  relaxAt = 0;
  /** number of badge types in the current round */
  badgeCount = BADGE_COUNT;

  private tokens = new Map<string, string>();
  private playerCounter = 0;
  private slotCounter = 0;
  private reqCounter = 0;
  private spareCounter = 0;
  private leader = -1;
  private relaxAnnounced = false;
  private worldDirty = true;
  private meDirty = new Set<string>();
  private rnd: () => number;
  readonly opts: Required<GameOptions>;

  constructor(private hooks: Hooks, opts: GameOptions = {}) {
    this.opts = {
      now: opts.now ?? Date.now,
      demoSeconds: opts.demoSeconds ?? 90,
      playSeconds: opts.playSeconds ?? 18 * 60,
      keysAfterSeconds: opts.keysAfterSeconds ?? 12 * 60,
      relaxAfterSeconds: opts.relaxAfterSeconds ?? 10 * 60,
      codeSeconds: opts.codeSeconds ?? 120,
      confirmSeconds: opts.confirmSeconds ?? 45,
      minTeam: opts.minTeam ?? 12,
      maxTeam: opts.maxTeam ?? 16,
      targetTeam: opts.targetTeam ?? 14,
      seed: opts.seed ?? Date.now(),
    };
    this.rnd = mulberry32(this.opts.seed);
  }

  private now() {
    return this.opts.now();
  }

  // ------------------------------------------------------------------ dirty tracking

  private touch() {
    this.worldDirty = true;
  }
  private touchMe(id: string) {
    if (id) this.meDirty.add(id);
  }
  private touchAll() {
    this.worldDirty = true;
    for (const id of this.players.keys()) this.meDirty.add(id);
  }

  // ------------------------------------------------------------------ joining

  private uniqueName(name: string, selfId?: string): string {
    const taken = new Set([...this.players.values()].filter((p) => p.id !== selfId).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 500; i++) {
      const cand = `${name.slice(0, 17)} ${i}`;
      if (!taken.has(cand.toLowerCase())) return cand;
    }
    return name;
  }

  /**
   * Join with a secret token (kept in the player's browser). The same token always gets the same
   * seat back. Other players only ever see the public id.
   */
  join(token: string, rawName: string): { ok: true; player: PlayerState } | { ok: false; error: string } {
    const existingId = this.tokens.get(token);
    const existing = existingId ? this.players.get(existingId) : undefined;
    if (existing) {
      existing.connected = true;
      this.touchAll();
      return { ok: true, player: existing };
    }
    if (this.players.size >= 500) return { ok: false, error: 'This event is full.' };
    const id = `u${++this.playerCounter}`;
    const p: PlayerState = {
      id,
      token,
      name: this.uniqueName(cleanName(rawName)),
      connected: true,
      team: -1,
      hold: -1,
      need: -1,
      fixed: false,
      fixedAt: 0,
      absent: false,
      // anyone arriving after the lobby closes can watch but has no badge
      spectator: this.phase !== 'lobby',
      helps: 0,
      joinedAt: this.now(),
      codeFails: 0,
      codeLockUntil: 0,
    };
    this.players.set(id, p);
    this.tokens.set(token, id);
    this.touchAll();
    return { ok: true, player: p };
  }

  setConnected(id: string, connected: boolean) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    this.touch();
  }

  /** Leaving in the lobby frees the seat. At any other time the player simply goes offline. */
  leave(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby') {
      this.players.delete(id);
      this.tokens.delete(p.token);
      this.touch();
    } else {
      this.setConnected(id, false);
    }
  }

  // ------------------------------------------------------------------ host actions

  hostAction(ev: string, payload: any): Result {
    switch (ev) {
      case 'demo':
        return this.startDemo(Number(payload?.seconds) || undefined);
      case 'teams':
        return this.createTeams({ min: Number(payload?.min) || undefined, max: Number(payload?.max) || undefined });
      case 'start':
        return this.startPlay({
          playSeconds: Number(payload?.playSeconds) || undefined,
          keysAfterSeconds: payload?.keysAfterSeconds === 0 ? 0 : Number(payload?.keysAfterSeconds) || undefined,
          relaxAfterSeconds: payload?.relaxAfterSeconds === 0 ? 0 : Number(payload?.relaxAfterSeconds) || undefined,
        });
      case 'keys':
        return this.releaseKeys();
      case 'relax':
        return this.relaxNow();
      case 'absent':
        return this.markAbsent(String(payload?.id ?? ''));
      case 'reopen':
        return this.reopenLobby();
      case 'end':
        return this.finish('host');
      default:
        return fail('Unknown host action.');
    }
  }

  private activePlayers(): PlayerState[] {
    return [...this.players.values()].filter((p) => !p.spectator);
  }

  startDemo(seconds?: number): Result {
    if (this.phase !== 'lobby') return fail('The demo can only start from the lobby.');
    const list = shuffle(this.activePlayers(), this.rnd);
    if (list.length < 2) return fail('At least 2 players are needed for the demo.');
    const teamOf = list.map((_, i) => i % 3);
    const s = makeSetup(teamOf, 3, this.rnd, 0);
    list.forEach((p, i) => {
      p.team = -1;
      p.hold = s.hold[i];
      p.need = s.need[i];
      p.fixed = false;
      p.helps = 0;
    });
    this.badgeCount = s.types;
    this.demoEndsAt = this.now() + (seconds ?? this.opts.demoSeconds) * 1000;
    this.phase = 'demo';
    this.touchAll();
    return OK;
  }

  createTeams(o: { min?: number; max?: number } = {}): Result {
    if (this.phase !== 'lobby') return fail('Teams can only be created from the lobby.');
    const list = shuffle(this.activePlayers(), this.rnd);
    if (list.length < 2) return fail('At least 2 players are needed.');
    const min = Math.max(2, Math.floor(o.min ?? this.opts.minTeam));
    const max = Math.max(min, Math.floor(o.max ?? this.opts.maxTeam));
    const plan = planTeams(list.length, min, max, this.opts.targetTeam);
    const teamOf: number[] = [];
    plan.sizes.forEach((sz, t) => {
      for (let k = 0; k < sz; k++) teamOf.push(t);
    });
    let setup;
    try {
      setup = makeSetup(teamOf, BADGE_COUNT, this.rnd);
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'Could not create teams.');
    }
    this.teams = plan.sizes.map((_, t) => ({
      id: t,
      name: `Floor ${t + 1}`,
      color: TEAM_COLORS[t % TEAM_COLORS.length],
      members: [],
      keys: 0,
      openedAt: 0,
      slot: 0,
      helps: 0,
      helpsAt: 0,
    }));
    list.forEach((p, i) => {
      p.team = teamOf[i];
      p.hold = setup.hold[i];
      p.need = setup.need[i];
      p.fixed = false;
      p.absent = false;
      p.helps = 0;
      this.teams[p.team].members.push(p.id);
    });
    this.badgeCount = setup.types;
    this.requests.clear();
    this.listings.clear();
    this.spares = [];
    this.slotCounter = 0;
    this.leader = -1;
    this.keysReleased = false;
    this.relaxAnnounced = false;
    this.ticker = [];
    this.say('info', `${this.teams.length} floors are ready. Find your teammates.`);
    this.phase = 'ready';
    this.touchAll();
    return OK;
  }

  startPlay(o: { playSeconds?: number; keysAfterSeconds?: number; relaxAfterSeconds?: number } = {}): Result {
    if (this.phase !== 'ready') return fail('Create teams first.');
    const t = this.now();
    this.playStartedAt = t;
    this.playEndsAt = t + (o.playSeconds ?? this.opts.playSeconds) * 1000;
    this.keysAt = t + (o.keysAfterSeconds ?? this.opts.keysAfterSeconds) * 1000;
    this.relaxAt = t + (o.relaxAfterSeconds ?? this.opts.relaxAfterSeconds) * 1000;
    this.keysReleased = false;
    this.relaxAnnounced = false;
    this.phase = 'play';
    this.say('info', 'The doors are open. Swaps need both of you to get your badge.');
    this.touchAll();
    return OK;
  }

  releaseKeys(): Result {
    if (this.phase !== 'play') return fail('Master Keys are only released during play.');
    if (this.keysReleased) return fail('Master Keys were already released.');
    for (const t of this.teams) {
      const unfixed = t.members.filter((id) => !this.players.get(id)?.fixed).length;
      t.keys += unfixed > 0 ? Math.max(1, Math.ceil(unfixed / 3)) : 0;
    }
    this.keysReleased = true;
    this.say('keys', 'Master Keys released. Open your Team tab.');
    this.touchAll();
    return OK;
  }

  /** Switch to the relaxed rule right now (the host can do this early). */
  relaxNow(): Result {
    if (this.phase !== 'play') return fail('The rule only changes during play.');
    if (this.relaxed()) return fail('Swaps are already relaxed.');
    this.relaxAt = this.now();
    this.announceRelaxed();
    return OK;
  }

  private announceRelaxed() {
    if (this.relaxAnnounced) return;
    this.relaxAnnounced = true;
    this.say('info', 'Relaxed swaps are on. One of you getting the right badge is now enough.');
    // requests that were not a match before may be valid now, so refresh everyone
    this.touchAll();
  }

  markAbsent(id: string): Result {
    if (this.phase !== 'play') return fail('Players can only be marked absent during play.');
    const p = this.players.get(id);
    if (!p || p.spectator) return fail('Player not found.');
    p.absent = true;
    if (!p.fixed) this.fixViaShelf(p);
    this.touchAll();
    this.afterFixes([p.team]);
    return OK;
  }

  reopenLobby(): Result {
    if (this.phase === 'lobby') return fail('Already in the lobby.');
    this.resetToLobby();
    return OK;
  }

  finish(reason: 'time' | 'all' | 'host'): Result {
    if (this.phase !== 'play') return fail('The game is not running.');
    this.phase = 'ended';
    this.requests.clear();
    this.listings.clear();
    const opened = this.teams.filter((t) => t.openedAt).length;
    this.say('info', reason === 'all' ? 'Every floor is open. Move-in complete.' : `Time. ${opened} of ${this.teams.length} floors opened.`);
    this.touchAll();
    return OK;
  }

  private resetToLobby() {
    this.phase = 'lobby';
    this.requests.clear();
    this.listings.clear();
    this.spares = [];
    this.teams = [];
    this.ticker = [];
    this.slotCounter = 0;
    this.leader = -1;
    this.keysReleased = false;
    this.relaxAnnounced = false;
    this.demoEndsAt = 0;
    this.playStartedAt = 0;
    this.playEndsAt = 0;
    this.keysAt = 0;
    this.relaxAt = 0;
    this.badgeCount = BADGE_COUNT;
    for (const [id, p] of this.players) {
      if (!p.connected) {
        this.players.delete(id);
        this.tokens.delete(p.token);
        continue;
      }
      p.team = -1;
      p.hold = -1;
      p.need = -1;
      p.fixed = false;
      p.fixedAt = 0;
      p.absent = false;
      p.spectator = false;
      p.helps = 0;
      p.codeFails = 0;
      p.codeLockUntil = 0;
    }
    this.touchAll();
  }

  // ------------------------------------------------------------------ player actions

  handle(pid: string, ev: string, payload: any): Result {
    let r: Result;
    switch (ev) {
      case 'post':
        r = this.post(pid, Number(payload?.hold), Number(payload?.need));
        break;
      case 'unpost':
        r = this.unpost(pid);
        break;
      case 'start':
        r = this.startSwap(pid);
        break;
      case 'enter':
        r = this.enterCode(pid, payload?.code);
        break;
      case 'respond':
        r = this.respond(pid, String(payload?.id ?? ''), !!payload?.accept);
        break;
      case 'cancel':
        r = this.cancel(pid);
        break;
      case 'claim':
        r = this.claim(pid, String(payload?.id ?? ''));
        break;
      case 'key':
        r = this.useKey(pid, String(payload?.target ?? ''));
        break;
      case 'leave':
        this.leave(pid);
        return OK;
      default:
        return fail('Unknown action.');
    }
    if (!r.ok) this.hooks.toast(pid, { text: r.error, kind: 'warn' });
    return r;
  }

  /** True once the relaxed rule is on. Always false outside play, so the demo stays strict. */
  relaxed(): boolean {
    return this.phase === 'play' && this.now() >= this.relaxAt;
  }

  /**
   * Whether a swap between a and b is allowed right now.
   * Strict: both must end with the badge they need. Relaxed: at least one must.
   */
  canSwap(a: PlayerState, b: PlayerState): boolean {
    if (a.spectator || b.spectator || a.fixed || b.fixed) return false;
    if (a.hold < 0 || b.hold < 0) return false;
    const aGets = b.hold === a.need;
    const bGets = a.hold === b.need;
    return this.relaxed() ? aGets || bGets : aGets && bGets;
  }

  private swapsOpen(): Result {
    if (this.phase === 'ready') return fail('Swapping starts when the host begins the game.');
    if (this.phase !== 'demo' && this.phase !== 'play') return fail('The game is not running.');
    return OK;
  }

  private outgoingOf(id: string): RequestState | undefined {
    for (const r of this.requests.values()) if (r.from === id) return r;
    return undefined;
  }

  private incomingOf(id: string): RequestState[] {
    const out: RequestState[] = [];
    for (const r of this.requests.values()) if (r.to === id) out.push(r);
    return out;
  }

  private dropRequest(r: RequestState) {
    this.requests.delete(r.id);
    this.touchMe(r.from);
    this.touchMe(r.to);
  }

  private dropRequestsOf(id: string) {
    for (const r of [...this.requests.values()]) if (r.from === id || r.to === id) this.dropRequest(r);
  }

  private newCode(): string {
    const used = new Set([...this.requests.values()].map((r) => r.code));
    for (let tries = 0; tries < 1000; tries++) {
      let c = '';
      for (let i = 0; i < CODE_LENGTH; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!used.has(c)) return c;
    }
    throw new Error('No free swap codes.');
  }

  // ---- marketplace

  /** Enter the marketplace: say which badge you hold and which you need. It must match the truth. */
  post(pid: string, hold: number, need: number): Result {
    const open = this.swapsOpen();
    if (!open.ok) return open;
    const p = this.players.get(pid);
    if (!p || p.spectator) return fail('Player not found.');
    if (p.fixed) return fail('You are already done.');
    if (hold !== p.hold || need !== p.need) {
      return fail(`That does not match your badges. Check your Me tab: you hold ${badgeName(p.hold)} and need ${badgeName(p.need)}.`);
    }
    this.listings.set(pid, { hold, need, at: this.now() });
    this.touchMe(pid);
    this.touch();
    return OK;
  }

  unpost(pid: string): Result {
    if (this.listings.delete(pid)) {
      this.touchMe(pid);
      this.touch();
    }
    return OK;
  }

  private delist(id: string) {
    if (this.listings.delete(id)) this.touch();
  }

  // ---- swaps with a code

  /** Player A met someone. Create the code to share. */
  startSwap(pid: string): Result {
    const open = this.swapsOpen();
    if (!open.ok) return open;
    const p = this.players.get(pid);
    if (!p || p.spectator) return fail('Player not found.');
    if (p.fixed) return fail('You are already done.');
    if (this.outgoingOf(pid)) return fail('You already have a swap open. Cancel it first.');
    const id = `r${++this.reqCounter}`;
    this.requests.set(id, { id, from: pid, to: '', code: this.newCode(), expiresAt: this.now() + this.opts.codeSeconds * 1000 });
    this.touchMe(pid);
    return OK;
  }

  /** Player B types the code A shows. If the swap is allowed, B gets a confirm prompt. */
  enterCode(pid: string, raw: unknown): Result {
    const open = this.swapsOpen();
    if (!open.ok) return open;
    const b = this.players.get(pid);
    if (!b || b.spectator) return fail('Player not found.');
    if (b.fixed) return fail('You are already done.');
    const now = this.now();
    if (b.codeLockUntil > now) return fail(`Too many wrong codes. Try again in ${Math.ceil((b.codeLockUntil - now) / 1000)} seconds.`);
    const code = normalizeCode(raw);
    if (code.length !== CODE_LENGTH) return fail(`Codes have ${CODE_LENGTH} characters.`);
    if (this.incomingOf(pid).length) return fail('Answer your open swap first.');
    const r = [...this.requests.values()].find((x) => x.code === code && !x.to);
    if (!r) {
      b.codeFails++;
      if (b.codeFails >= MAX_WRONG_CODES) {
        b.codeFails = 0;
        b.codeLockUntil = now + CODE_LOCK_MS;
        return fail(`Too many wrong codes. Wait ${CODE_LOCK_MS / 1000} seconds.`);
      }
      return fail('No open swap has that code. Check it with the other person.');
    }
    if (r.from === pid) return fail('That is your own code. Give it to the person you met.');
    const a = this.players.get(r.from);
    if (!a || a.fixed) {
      this.dropRequest(r);
      return fail('That swap is no longer open.');
    }
    if (!this.canSwap(a, b)) {
      return fail(
        this.relaxed()
          ? 'That swap would not help either of you.'
          : 'Not a match. Until relaxed swaps start, both of you must get the badge you need.',
      );
    }
    b.codeFails = 0;
    r.to = pid;
    r.expiresAt = now + this.opts.confirmSeconds * 1000;
    this.touchMe(a.id);
    this.touchMe(pid);
    this.hooks.toast(a.id, { text: `${b.name} entered your code. Waiting for them to confirm.`, kind: 'info' });
    return OK;
  }

  /** Cancel a swap you started. */
  cancel(pid: string): Result {
    const r = this.outgoingOf(pid);
    if (r) {
      const other = r.to;
      this.dropRequest(r);
      if (other) this.hooks.toast(other, { text: 'The other person cancelled the swap.', kind: 'info' });
    }
    return OK;
  }

  /** The second person confirms or declines the swap they entered a code for. */
  respond(pid: string, reqId: string, accept: boolean): Result {
    const r = this.requests.get(reqId);
    if (!r || r.to !== pid) return fail('That swap is no longer open.');
    const a = this.players.get(r.from);
    const b = this.players.get(r.to);
    if (!a || !b) {
      this.dropRequest(r);
      return fail('That swap is no longer open.');
    }
    if (!accept) {
      this.dropRequest(r);
      this.hooks.toast(a.id, { text: `${b.name} declined.`, kind: 'info' });
      return OK;
    }
    if (this.phase !== 'demo' && this.phase !== 'play') {
      this.dropRequest(r);
      return fail('The game is not running.');
    }
    if (!this.canSwap(a, b)) {
      this.dropRequest(r);
      this.hooks.toast(a.id, { text: `Your swap with ${b.name} was cancelled because badges changed.`, kind: 'info' });
      return fail('Badges changed, so that swap was cancelled.');
    }
    this.swap(a, b);
    return OK;
  }

  private swap(a: PlayerState, b: PlayerState) {
    const aGave = a.hold;
    const bGave = b.hold;
    a.hold = bGave;
    b.hold = aGave;
    const newly: PlayerState[] = [];
    for (const x of [a, b]) {
      if (x.hold === x.need && !x.fixed) {
        x.fixed = true;
        x.fixedAt = this.now();
        newly.push(x);
      }
    }
    // help credit: a cross-team swap credits the team of whoever handed over a needed badge
    if (this.phase === 'play' && a.team !== b.team) {
      if (newly.includes(a)) this.creditHelp(b);
      if (newly.includes(b)) this.creditHelp(a);
    }
    this.dropRequestsOf(a.id);
    this.dropRequestsOf(b.id);
    // their holdings changed, so any marketplace listing is out of date
    this.delist(a.id);
    this.delist(b.id);
    this.hooks.toast(a.id, { text: `Swapped with ${b.name}. You now hold ${badgeName(a.hold)}.${a.fixed ? ' You are done.' : ''}`, kind: 'ok' });
    this.hooks.toast(b.id, { text: `Swapped with ${a.name}. You now hold ${badgeName(b.hold)}.${b.fixed ? ' You are done.' : ''}`, kind: 'ok' });
    this.touchMe(a.id);
    this.touchMe(b.id);
    this.touch();
    this.afterFixes([a.team, b.team]);
  }

  private creditHelp(helper: PlayerState) {
    helper.helps++;
    const t = this.teams[helper.team];
    if (!t) return;
    t.helps++;
    t.helpsAt = this.now();
    this.updateLeader();
  }

  private updateLeader() {
    let best: TeamState | undefined;
    for (const t of this.teams) {
      if (t.helps <= 0) continue;
      if (!best || t.helps > best.helps || (t.helps === best.helps && t.helpsAt < best.helpsAt)) best = t;
    }
    const id = best ? best.id : -1;
    if (id !== this.leader && best) {
      this.leader = id;
      this.say('lead', `${best.name} takes the Best Neighbour lead (${best.helps} ${best.helps === 1 ? 'help' : 'helps'}).`);
    }
  }

  /** Hand a stuck player the badge they need. Their old badge goes to the Spare shelf. */
  private fixViaShelf(p: PlayerState) {
    this.spares.push({ id: `s${++this.spareCounter}`, badge: p.hold });
    p.hold = p.need;
    p.fixed = true;
    p.fixedAt = this.now();
    this.dropRequestsOf(p.id);
    this.delist(p.id);
    this.touchMe(p.id);
  }

  claim(pid: string, spareId: string): Result {
    if (this.phase !== 'play') return fail('The Spare shelf is only open during play.');
    const p = this.players.get(pid);
    const s = this.spares.find((x) => x.id === spareId);
    if (!p || p.spectator) return fail('Player not found.');
    if (p.fixed) return fail('You are already done.');
    if (!s) return fail('That badge is gone.');
    if (s.badge !== p.need) return fail('That is not the badge you need.');
    const old = p.hold;
    p.hold = s.badge;
    s.badge = old;
    p.fixed = true;
    p.fixedAt = this.now();
    this.dropRequestsOf(p.id);
    this.delist(p.id);
    this.hooks.toast(pid, { text: `You took ${badgeName(p.hold)} from the Spare shelf. You are done.`, kind: 'ok' });
    this.touchMe(pid);
    this.touch();
    this.afterFixes([p.team]);
    return OK;
  }

  useKey(pid: string, targetId: string): Result {
    if (this.phase !== 'play') return fail('Master Keys are only used during play.');
    const me = this.players.get(pid);
    const target = this.players.get(targetId);
    if (!me || !target || me.spectator || target.spectator) return fail('Player not found.');
    if (me.team !== target.team) return fail('You can only use a Master Key on a teammate.');
    const team = this.teams[me.team];
    if (!team || team.keys <= 0) return fail('Your team has no Master Keys left.');
    if (target.fixed) return fail(`${target.name} is already done.`);
    team.keys--;
    this.fixViaShelf(target);
    this.hooks.toast(targetId, { text: `${me.name} used a Master Key on you. You are done.`, kind: 'ok' });
    if (pid !== targetId) this.hooks.toast(pid, { text: `${target.name} is fixed.`, kind: 'ok' });
    this.touch();
    this.afterFixes([team.id]);
    return OK;
  }

  // ------------------------------------------------------------------ completion

  private afterFixes(teamIds: number[]) {
    if (this.phase !== 'play') return;
    for (const id of new Set(teamIds)) this.checkTeam(id);
    if (this.teams.length && this.teams.every((t) => t.openedAt > 0)) this.finish('all');
  }

  private checkTeam(id: number) {
    const t = this.teams[id];
    if (!t || t.openedAt > 0) return;
    if (!t.members.every((m) => this.players.get(m)?.fixed)) return;
    t.openedAt = this.now();
    t.slot = ++this.slotCounter;
    this.say('open', `${t.name} is open. Finished #${t.slot}.`);
    this.touchAll();
  }

  private say(kind: TickerItem['kind'], text: string) {
    this.ticker.push({ t: this.now(), text, kind });
    if (this.ticker.length > 40) this.ticker.splice(0, this.ticker.length - 40);
    this.touch();
  }

  // ------------------------------------------------------------------ clock

  tick() {
    const now = this.now();
    for (const r of [...this.requests.values()]) {
      if (r.expiresAt <= now) {
        this.dropRequest(r);
        const a = this.players.get(r.from);
        const b = r.to ? this.players.get(r.to) : undefined;
        if (a) this.hooks.toast(a.id, { text: b ? `${b.name} did not confirm. The swap expired.` : 'Your swap code expired. Start a new swap.', kind: 'info' });
        if (b) this.hooks.toast(b.id, { text: 'That swap expired.', kind: 'info' });
      }
    }
    if (this.phase === 'demo' && now >= this.demoEndsAt) {
      this.resetToLobby();
    } else if (this.phase === 'play') {
      if (!this.relaxAnnounced && now >= this.relaxAt) this.announceRelaxed();
      if (!this.keysReleased && now >= this.keysAt) this.releaseKeys();
      if (now >= this.playEndsAt) this.finish('time');
    }
  }

  // ------------------------------------------------------------------ views

  private teamInfo(t: TeamState): TeamInfo {
    let fixed = 0;
    for (const id of t.members) if (this.players.get(id)?.fixed) fixed++;
    return { id: t.id, name: t.name, color: t.color, size: t.members.length, fixed, keys: t.keys, openedAt: t.openedAt, slot: t.slot, helps: t.helps };
  }

  world(): World {
    const rows: PlayerRow[] = [];
    let connected = 0;
    let spectators = 0;
    for (const p of this.players.values()) {
      if (p.spectator) {
        spectators++;
        continue;
      }
      if (p.connected) connected++;
      rows.push([p.id, p.name, p.team, p.hold, p.fixed ? 1 : 0, p.connected ? 1 : 0, p.absent ? 1 : 0]);
    }
    const listings: ListingRow[] = [];
    for (const [id, l] of [...this.listings].sort((x, y) => x[1].at - y[1].at)) {
      const p = this.players.get(id);
      if (p && !p.fixed && !p.spectator) listings.push([id, l.hold, l.need]);
    }
    const plan = this.phase === 'lobby' ? planTeams(rows.length, this.opts.minTeam, this.opts.maxTeam, this.opts.targetTeam) : { sizes: this.teams.map((t) => t.members.length), warning: undefined };
    return {
      phase: this.phase,
      now: this.now(),
      demoEndsAt: this.demoEndsAt,
      playStartedAt: this.playStartedAt,
      playEndsAt: this.playEndsAt,
      keysAt: this.keysAt,
      keysReleased: this.keysReleased,
      relaxAt: this.relaxAt,
      relaxed: this.relaxed(),
      count: rows.length,
      connected,
      spectators,
      badgeCount: this.badgeCount,
      players: rows,
      teams: this.teams.map((t) => this.teamInfo(t)),
      spares: this.spares.map((s) => ({ id: s.id, badge: s.badge })),
      listings,
      plan: { teams: plan.sizes.length, sizes: plan.sizes, warning: plan.warning },
    };
  }

  me(pid: string): Me | undefined {
    const p = this.players.get(pid);
    if (!p) return undefined;
    const team = this.teams[p.team];
    const incoming: IncomingRequest[] = this.incomingOf(pid).map((r) => {
      const from = this.players.get(r.from)!;
      return {
        id: r.id,
        fromId: from.id,
        fromName: from.name,
        fromTeam: this.teams[from.team]?.name ?? '',
        give: p.hold,
        get: from.hold,
        fixesYou: from.hold === p.need,
        fixesThem: p.hold === from.need,
        expiresAt: r.expiresAt,
      };
    });
    const out = this.outgoingOf(pid);
    let outgoing: OutgoingRequest | null = null;
    if (out) {
      const to = out.to ? this.players.get(out.to) : undefined;
      outgoing = {
        id: out.id,
        code: out.code,
        locked: !!to,
        toId: to?.id ?? '',
        toName: to?.name ?? '',
        give: p.hold,
        get: to ? to.hold : -1,
        fixesYou: !!to && to.hold === p.need,
        fixesThem: !!to && p.hold === to.need,
        expiresAt: out.expiresAt,
      };
    }
    const listing = this.listings.get(pid);
    return {
      id: p.id,
      name: p.name,
      team: p.team,
      teamName: team?.name ?? '',
      teamColor: team?.color ?? '',
      hold: p.hold,
      need: p.need,
      fixed: p.fixed,
      absent: p.absent,
      spectator: p.spectator,
      helps: p.helps,
      listed: listing ? { hold: listing.hold, need: listing.need } : null,
      incoming,
      outgoing,
    };
  }

  board(): BoardView {
    const teams: BoardTeam[] = this.teams.map((t) => {
      const info = this.teamInfo(t);
      return { id: t.id, name: t.name, color: t.color, size: info.size, fixed: info.fixed, pct: info.size ? Math.round((info.fixed / info.size) * 100) : 0, openedAt: t.openedAt, slot: t.slot, helps: t.helps };
    });
    teams.sort((x, y) => {
      if (x.slot && y.slot) return x.slot - y.slot;
      if (x.slot) return -1;
      if (y.slot) return 1;
      return y.fixed / Math.max(1, y.size) - x.fixed / Math.max(1, x.size) || y.helps - x.helps || x.id - y.id;
    });
    let connected = 0;
    let count = 0;
    let fixedTotal = 0;
    for (const p of this.players.values()) {
      if (p.spectator) continue;
      count++;
      if (p.connected) connected++;
      if (p.fixed) fixedTotal++;
    }
    return {
      phase: this.phase,
      now: this.now(),
      demoEndsAt: this.demoEndsAt,
      playStartedAt: this.playStartedAt,
      playEndsAt: this.playEndsAt,
      keysAt: this.keysAt,
      keysReleased: this.keysReleased,
      relaxAt: this.relaxAt,
      relaxed: this.relaxed(),
      count,
      connected,
      fixedTotal,
      total: this.phase === 'play' || this.phase === 'ended' || this.phase === 'ready' ? count : 0,
      teams,
      bestNeighbour: this.leader,
      ticker: this.ticker.slice(-14),
    };
  }

  /** Push the views that changed. Call every few hundred milliseconds. */
  flush() {
    if (this.worldDirty) {
      this.worldDirty = false;
      this.hooks.world(this.world());
      this.hooks.board(this.board());
    }
    if (this.meDirty.size) {
      const ids = [...this.meDirty];
      this.meDirty.clear();
      for (const id of ids) {
        const m = this.me(id);
        if (m) this.hooks.me(id, m);
      }
    }
  }

  stats() {
    let humans = 0;
    for (const p of this.players.values()) if (p.connected) humans++;
    return { phase: this.phase, players: this.players.size, connected: humans, teams: this.teams.length, requests: this.requests.size };
  }
}
