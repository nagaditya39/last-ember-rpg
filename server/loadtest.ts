/**
 * Load test: opens PLAYERS real Socket.IO clients plus a host and a board against a running server,
 * creates teams, starts the game and has every client trade badges like a real phone would:
 * enter the marketplace, start a swap, read the code to the partner, partner enters it and confirms.
 *
 *   HOST_KEY=secret npm start                                   (in one terminal)
 *   TARGET=http://localhost:3000 HOST_KEY=secret PLAYERS=180 npm run loadtest
 *
 * Reports join time, how fast codes and confirm prompts arrive, how many floors opened,
 * message size and unexpected disconnects. Run it against your deployed URL to measure the real host.
 * Numbers from localhost only prove the code path works.
 */
import { io, type Socket } from 'socket.io-client';
import type { BoardView, Me, World } from '../shared/types';
import { LIST, ROW } from '../shared/types';

const TARGET = process.env.TARGET ?? 'http://localhost:3000';
const HOST_KEY = process.env.HOST_KEY ?? '';
const PLAYERS = Number(process.env.PLAYERS ?? 180);
const SECONDS = Number(process.env.SECONDS ?? 90);
const THINK_MS = Number(process.env.THINK_MS ?? 1500);

if (!HOST_KEY) {
  console.log('Set HOST_KEY to the key the server printed (or the HOST_KEY you started it with).');
  process.exit(2);
}

interface Bot {
  idx: number;
  s: Socket;
  id: string;
  me?: Me;
  world?: World;
  /** when this bot emitted start, 0 if not waiting for a code */
  startedAt: number;
  partner: string;
  /** when someone told this bot's socket to enter a code, 0 if none */
  enteredAt: number;
  worldMsgs: number;
}

const codeDelays: number[] = [];
const confirmDelays: number[] = [];
const byId = new Map<string, Bot>();
let disconnects = 0;
let worldBytes = 0;
let worldCount = 0;
let swapsStarted = 0;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function connectBot(idx: number): Promise<Bot> {
  return new Promise((resolve) => {
    const s = io(TARGET, { transports: ['websocket'], reconnection: true });
    const bot: Bot = { idx, s, id: '', startedAt: 0, partner: '', enteredAt: 0, worldMsgs: 0 };
    s.on('connect', () => s.emit('join', { name: `Bot ${idx}`, token: `loadtest-${idx}` }));
    s.on('disconnect', () => disconnects++);
    s.on('joined', (d: { id: string }) => {
      bot.id = d.id;
      byId.set(d.id, bot);
      resolve(bot);
    });
    s.on('fatal', (e: { message: string }) => console.log(`bot ${idx} refused: ${e.message}`));
    s.on('world', (w: World) => {
      bot.world = w;
      bot.worldMsgs++;
      worldCount++;
      if (idx === 0) worldBytes += JSON.stringify(w).length;
    });
    s.on('me', (m: Me) => {
      bot.me = m;
      // the starter got a code: walk it over to the partner, who types it in
      if (bot.startedAt && m.outgoing && !m.outgoing.locked) {
        codeDelays.push(Date.now() - bot.startedAt);
        const partner = byId.get(bot.partner);
        bot.startedAt = 0;
        if (partner) {
          partner.enteredAt = Date.now();
          partner.s.emit('enter', { code: m.outgoing.code });
        }
      }
      // the partner got a confirm prompt: answer like a person would, a moment later
      const inc = m.incoming[0];
      if (inc) {
        if (bot.enteredAt) {
          confirmDelays.push(Date.now() - bot.enteredAt);
          bot.enteredAt = 0;
        }
        setTimeout(() => s.emit('respond', { id: inc.id, accept: true }), 200 + Math.random() * 800);
      }
    });
  });
}

function act(bot: Bot) {
  const me = bot.me;
  const w = bot.world;
  if (!me || !w || w.phase !== 'play' || me.fixed) return;
  if (me.outgoing) {
    // a code nobody entered for a while: give up and try someone else
    if (!me.outgoing.locked && bot.startedAt === 0 && Math.random() < 0.3) bot.s.emit('cancel');
    return;
  }
  if (!me.listed) {
    bot.s.emit('post', { hold: me.hold, need: me.need });
    return;
  }
  const players = new Map(w.players.map((r) => [r[ROW.id], r] as const));
  const pool = w.listings.filter((l) => {
    const r = players.get(l[LIST.id]);
    if (!r || r[ROW.fixed] || l[LIST.id] === me.id) return false;
    const aGets = l[LIST.hold] === me.need;
    const bGets = l[LIST.need] === me.hold;
    return w.relaxed ? aGets || bGets : aGets && bGets;
  });
  if (!pool.length) return;
  const target = pool[Math.floor(Math.random() * pool.length)];
  bot.partner = target[LIST.id];
  bot.startedAt = Date.now();
  swapsStarted++;
  bot.s.emit('start');
}

async function main() {
  console.log(`Target ${TARGET}: ${PLAYERS} players, ${SECONDS}s of play`);
  const t0 = Date.now();
  const bots: Bot[] = [];
  const batch = 20;
  for (let i = 0; i < PLAYERS; i += batch) {
    bots.push(...(await Promise.all(Array.from({ length: Math.min(batch, PLAYERS - i) }, (_, k) => connectBot(i + k)))));
  }
  console.log(`All ${bots.length} players joined in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const host = io(TARGET, { transports: ['websocket'] });
  let board: BoardView | undefined;
  const hostReady = new Promise<void>((resolve, reject) => {
    host.on('connect', () => host.emit('host', { key: HOST_KEY }));
    host.on('host-ok', () => resolve());
    host.on('host-error', (e: { message: string }) => reject(new Error(e.message)));
  });
  host.on('board', (b: BoardView) => (board = b));
  host.on('host-result', (r: { ev: string; ok: boolean; error?: string }) => {
    if (!r.ok) console.log(`host ${r.ev} failed: ${r.error}`);
  });
  await hostReady;

  host.emit('h:teams', {});
  await sleep(1500);
  host.emit('h:start', {
    playSeconds: SECONDS,
    relaxAfterSeconds: Math.max(5, Math.floor(SECONDS * 0.4)),
    keysAfterSeconds: Math.max(5, Math.floor(SECONDS * 0.7)),
  });
  await sleep(1000);
  console.log(`Game started with ${board?.teams.length ?? '?'} teams`);

  const timers = bots.map((b) => setInterval(() => act(b), THINK_MS + (b.idx % 11) * 90));
  const deadline = Date.now() + SECONDS * 1000;
  while (Date.now() < deadline && board?.phase !== 'ended') {
    await sleep(2000);
    if (board) console.log(`  ${board.fixedTotal}/${board.total} fixed, ${board.teams.filter((t) => t.slot).length}/${board.teams.length} floors open, ${board.relaxed ? 'relaxed' : 'strict'}`);
  }
  timers.forEach(clearInterval);
  await sleep(1500);

  const q = (arr: number[], p: number) => {
    const a = [...arr].sort((x, y) => x - y);
    return a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
  };
  console.log(`\nresult: phase ${board?.phase}, ${board?.fixedTotal}/${board?.total} fixed, ${board?.teams.filter((t) => t.slot).length}/${board?.teams.length} floors open`);
  console.log(`swaps started: ${swapsStarted}`);
  console.log(`start -> starter sees the code (ms):   p50 ${q(codeDelays, 0.5)}  p95 ${q(codeDelays, 0.95)}  max ${q(codeDelays, 1)}  (n=${codeDelays.length})`);
  console.log(`enter code -> partner sees confirm (ms): p50 ${q(confirmDelays, 0.5)}  p95 ${q(confirmDelays, 0.95)}  max ${q(confirmDelays, 1)}  (n=${confirmDelays.length})`);
  console.log(`world updates received per player: ${(worldCount / bots.length).toFixed(0)}, typical size ${(worldBytes / Math.max(1, bots[0].worldMsgs) / 1024).toFixed(1)} kB`);
  console.log(`unexpected disconnects: ${disconnects}`);
  bots.forEach((b) => b.s.close());
  host.close();
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
