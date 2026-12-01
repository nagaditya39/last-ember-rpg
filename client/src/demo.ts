/**
 * Browser-only demo for GitHub Pages. One Game lives in the page with practice colleagues
 * who swap badges on their own. It is shared by the player view, /board and /host routes
 * inside the same page, so a presenter can open each of them from the same tab group.
 * No server, no network.
 */
import { Game } from '../../shared/game';
import { BotDriver } from '../../shared/bots';
import { mulberry32 } from '../../shared/setup';
import type { Net, NetInit } from './net';

type Fn = (p: any) => void;

const FIRST = ['Asha', 'Ben', 'Chen', 'Dina', 'Eli', 'Farah', 'Gus', 'Hana', 'Ivan', 'Jia', 'Kofi', 'Lena', 'Mo', 'Nia', 'Omar', 'Priya', 'Quinn', 'Ravi', 'Sofia', 'Tariq'];
const LAST = ['Patel', 'Kim', 'Okafor', 'Rossi', 'Nguyen', 'Silva', 'Haddad', 'Novak', 'Cohen', 'Singh'];

class Hub {
  game: Game;
  worldL = new Set<Fn>();
  boardL = new Set<Fn>();
  meL = new Map<string, Set<Fn>>();
  toastL = new Map<string, Set<Fn>>();
  humans = 0;
  started = false;
  private flushSoon = false;

  constructor() {
    const clone = (p: unknown) => structuredClone(p);
    this.game = new Game(
      {
        world: (p) => this.worldL.forEach((f) => f(clone(p))),
        board: (p) => this.boardL.forEach((f) => f(clone(p))),
        me: (id, p) => this.meL.get(id)?.forEach((f) => f(clone(p))),
        toast: (id, t) => this.toastL.get(id)?.forEach((f) => f(clone(t))),
      },
      // the real game is strict for 10 minutes. The preview relaxes after 2 so you can see both rules.
      { playSeconds: 10 * 60, keysAfterSeconds: 4 * 60, relaxAfterSeconds: 2 * 60, demoSeconds: 60 },
    );
    const ids = new Set<string>();
    for (let i = 0; i < 59; i++) {
      const name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`;
      const r = this.game.join(`bot-${i}`, name);
      if (r.ok) ids.add(r.player.id);
    }
    // practice colleagues act slowly (one swap every 1.2 s) so a person has time to play.
    // When you tap Start a swap, a colleague with a matching badge walks over and enters your code.
    const driver = new BotDriver(this.game, mulberry32(11), { ids, serveHumanChance: 0.6, useKeys: false, maxActs: 1 });
    setInterval(() => this.game.tick(), 1000);
    setInterval(() => this.game.flush(), 300);
    setInterval(() => {
      driver.step();
    }, 1200);
  }

  /** When the first real person arrives, run the host's part automatically. */
  humanArrived() {
    this.humans++;
    if (this.started) return;
    this.started = true;
    setTimeout(() => {
      if (this.game.phase === 'lobby') {
        this.game.createTeams();
        this.game.startPlay();
        this.game.flush();
      }
    }, 800);
  }

  kick() {
    if (this.flushSoon) return;
    this.flushSoon = true;
    setTimeout(() => {
      this.flushSoon = false;
      this.game.flush();
    }, 30);
  }
}

let hub: Hub | undefined;
const getHub = () => (hub ??= new Hub());

export function attachDemo(init: NetInit): Net {
  const h = getHub();
  const handlers = new Map<string, Fn>();
  const fire = (ev: string, p: unknown) => {
    const f = handlers.get(ev);
    if (f) queueMicrotask(() => f(structuredClone(p)));
  };
  const cleanups: (() => void)[] = [];
  let pid = '';

  const add = (map: Map<string, Set<Fn>>, key: string, fn: Fn) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(fn);
    cleanups.push(() => map.get(key)?.delete(fn));
  };
  const addSet = (set: Set<Fn>, fn: Fn) => {
    set.add(fn);
    cleanups.push(() => set.delete(fn));
  };

  // let the page register its handlers before the first events fire
  setTimeout(() => {
    if (init.role === 'player') {
      const r = h.game.join(init.token ?? 'demo-me', init.name ?? 'You');
      if (!r.ok) return fire('fatal', { message: r.error });
      pid = r.player.id;
      h.humanArrived();
      addSet(h.worldL, (p) => fire('world', p));
      add(h.meL, pid, (p) => fire('me', p));
      add(h.toastL, pid, (p) => fire('toast', p));
      fire('joined', { id: pid });
      fire('world', h.game.world());
      fire('me', h.game.me(pid));
    } else if (init.role === 'board') {
      addSet(h.boardL, (p) => fire('board', p));
      fire('board', h.game.board());
    } else {
      addSet(h.worldL, (p) => fire('world', p));
      addSet(h.boardL, (p) => fire('board', p));
      fire('host-ok', {});
      fire('world', h.game.world());
      fire('board', h.game.board());
    }
  }, 0);

  return {
    emit: (ev, p) => {
      if (init.role === 'player' && pid) {
        h.game.handle(pid, ev, p);
        if (ev === 'leave') cleanups.splice(0).forEach((c) => c());
      } else if (init.role === 'host' && ev.startsWith('h:')) {
        const r = h.game.hostAction(ev.slice(2), p);
        fire('host-result', { ev: ev.slice(2), ...r });
      }
      h.kick();
    },
    on: (ev, fn) => {
      handlers.set(ev, fn);
    },
    close: () => {
      cleanups.splice(0).forEach((c) => c());
      if (init.role === 'player' && pid) h.game.setConnected(pid, false);
    },
  };
}
