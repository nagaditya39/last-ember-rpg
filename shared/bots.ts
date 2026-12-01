/**
 * Practice players. They use only the public player actions (post, start, enter, respond,
 * claim, key), exactly like a real phone would, so the simulator exercises the same code paths.
 * Used by the simulator and by the single-file browser demo.
 */
import type { Game, PlayerState } from './game';
import { shuffle } from './setup';

export interface BotOptions {
  /** ids of players this driver controls */
  ids: Set<string>;
  /** chance per step that a bot walks over to a human who started a swap and enters their code */
  serveHumanChance?: number;
  /** if true, bots use Master Keys as soon as their team has them */
  useKeys?: boolean;
  /** stop a step after this many swaps, so a demo does not finish before a human can play */
  maxActs?: number;
}

export class BotDriver {
  constructor(private game: Game, private rnd: () => number, private o: BotOptions) {}

  private isBot(p: PlayerState) {
    return this.o.ids.has(p.id);
  }

  /** bot `a` starts a swap with bot `b` using a code, the way two people would. */
  private swapWith(a: PlayerState, b: PlayerState): boolean {
    const g = this.game;
    if (!g.startSwap(a.id).ok) return false;
    const req = [...g.requests.values()].find((r) => r.from === a.id && !r.to);
    if (!req) return false;
    if (g.enterCode(b.id, req.code).ok && g.respond(b.id, req.id, true).ok) return true;
    g.cancel(a.id);
    return false;
  }

  /** One round of bot activity. Returns how many actions it took. */
  step(): number {
    const g = this.game;
    if (g.phase !== 'play' && g.phase !== 'demo') return 0;
    let acts = 0;
    const all = [...g.players.values()].filter((p) => !p.spectator);
    const unfixed = all.filter((p) => !p.fixed);
    const bots = shuffle(unfixed.filter((p) => this.isBot(p)), this.rnd);

    // enter the marketplace (so humans can see practice colleagues)
    for (const bot of bots) if (!g.listings.has(bot.id)) g.post(bot.id, bot.hold, bot.need);

    // a human started a swap and is waiting with a code: a bot with a matching badge walks over
    for (const r of [...g.requests.values()]) {
      if (r.to) continue;
      const a = g.players.get(r.from);
      if (!a || this.isBot(a) || this.rnd() >= (this.o.serveHumanChance ?? 0.5)) continue;
      const partners = shuffle(
        bots.filter((b) => !b.fixed && g.canSwap(a, b)),
        this.rnd,
      );
      for (const b of partners) {
        if (g.enterCode(b.id, r.code).ok && g.respond(b.id, r.id, true).ok) {
          acts++;
          break;
        }
      }
    }

    for (const bot of bots) {
      if (this.o.maxActs && acts >= this.o.maxActs) break;
      if (bot.fixed) continue;

      // spare shelf and Master Keys
      if (g.phase === 'play') {
        const spare = g.spares.find((s) => s.badge === bot.need);
        if (spare && g.claim(bot.id, spare.id).ok) {
          acts++;
          continue;
        }
        const team = g.teams[bot.team];
        if (this.o.useKeys && team && team.keys > 0 && this.rnd() < 0.5) {
          if (g.useKey(bot.id, bot.id).ok) {
            acts++;
            continue;
          }
        }
      }

      // swap with another practice colleague. Prefer swaps that fix both of us.
      const partners = unfixed.filter((p) => p.id !== bot.id && !p.fixed && this.isBot(p) && g.canSwap(bot, p));
      if (!partners.length) continue;
      const mutual = partners.filter((p) => p.hold === bot.need && p.need === bot.hold);
      const pool = mutual.length ? mutual : partners;
      const target = pool[Math.floor(this.rnd() * pool.length)];
      if (this.swapWith(bot, target)) acts++;
    }
    return acts;
  }
}
