/**
 * Plays whole events through the real engine with practice players. Run: npm run sim
 * Practice players use the same actions as phones: enter the marketplace, start a swap,
 * enter its code, confirm.
 *
 * For each group size it checks:
 *   - team sizes are 12 to 16 and differ by at most 1 (when the size is large enough)
 *   - the badge setup invariants (conservation, nobody starts correct, balanced needs)
 *   - no team can finish using only teammates (so teams must mix)
 *   - strict phase: players are fixed in pairs only (both sides get their badge)
 *   - the relaxed rule that follows gets every player fixed, with Master Keys switched off
 *   - Master Keys, when used, also lead to a clean finish
 *   - the public views never contain a secret token or an open swap code
 */
import { Game } from '../shared/game';
import { BotDriver } from '../shared/bots';
import { checkSetup, mulberry32 } from '../shared/setup';

const SIZES = [24, 40, 60, 100, 140, 160, 170, 180, 200];
const RELAX_SECONDS = 600;
let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (!cond) {
    failures++;
    console.log(`  FAIL ${name}${detail ? ': ' + detail : ''}`);
  }
}

function build(n: number, seed: number) {
  const clock = { t: 1_000_000 };
  const g = new Game(
    { world: () => {}, board: () => {}, me: () => {}, toast: () => {} },
    { now: () => clock.t, seed, playSeconds: 3 * 3600, relaxAfterSeconds: RELAX_SECONDS },
  );
  const ids = new Set<string>();
  for (let i = 0; i < n; i++) {
    const r = g.join(`secret-token-${seed}-${i}`, `Player ${i}`);
    if (!r.ok) throw new Error(r.error);
    ids.add(r.player.id);
  }
  return { g, clock, ids };
}

function runOne(n: number, seed: number, useKeys: boolean) {
  const { g, clock, ids } = build(n, seed);
  const created = g.createTeams();
  if (!created.ok) throw new Error(created.error);
  const players = [...g.players.values()];
  const teamOf = players.map((p) => p.team);
  const problems = checkSetup(teamOf, g.badgeCount, { need: players.map((p) => p.need), hold: players.map((p) => p.hold) });
  check(`n=${n} seed=${seed} setup invariants`, problems.length === 0, problems.slice(0, 3).join('; '));

  const sizes = g.teams.map((t) => t.members.length);
  if (n >= 24) {
    check(`n=${n} team sizes in 12..16`, sizes.every((s) => s >= 12 && s <= 16), sizes.join(','));
    check(`n=${n} team sizes differ by at most 1`, Math.max(...sizes) - Math.min(...sizes) <= 1);
  }

  // Strategy: teammates only. No team may finish this way.
  const copy = players.map((p) => ({ team: p.team, hold: p.hold, need: p.need }));
  let moved = true;
  while (moved) {
    moved = false;
    for (const a of copy) {
      if (a.hold === a.need) continue;
      const b = copy.find((x) => x !== a && x.team === a.team && x.hold !== x.need && (x.hold === a.need || a.hold === x.need));
      if (b) {
        [a.hold, b.hold] = [b.hold, a.hold];
        moved = true;
      }
    }
  }
  const finishedAlone = g.teams.filter((t) => copy.filter((c) => c.team === t.id).every((c) => c.hold === c.need)).length;
  check(`n=${n} seed=${seed} no team can finish with teammates alone`, finishedAlone === 0, `${finishedAlone} teams did`);

  // keys run: release Master Keys on the first tick so keys, the shelf and claims are all exercised
  const start = g.startPlay({ keysAfterSeconds: useKeys ? 0 : 10 * 3600, relaxAfterSeconds: RELAX_SECONDS });
  if (!start.ok) throw new Error(start.error);
  const driver = new BotDriver(g, mulberry32(seed + 1), { ids, useKeys });
  let steps = 0;
  let idle = 0;
  let fixedAtRelax = -1;
  const t0 = clock.t;
  while (g.phase === 'play' && steps < 12000) {
    clock.t += 500;
    g.tick();
    if (fixedAtRelax < 0 && g.relaxed()) fixedAtRelax = [...g.players.values()].filter((p) => p.fixed).length;
    const acts = driver.step();
    g.flush();
    idle = acts === 0 ? idle + 1 : 0;
    if (idle > 4000) break;
    steps++;
  }
  if (!useKeys) {
    // during the strict phase every swap fixes both people, so fixed players come in pairs
    const strictFixed = fixedAtRelax >= 0 ? fixedAtRelax : [...g.players.values()].filter((p) => p.fixed).length;
    check(`n=${n} seed=${seed} strict phase fixes players in pairs`, strictFixed % 2 === 0, `${strictFixed} fixed`);
  }
  check(`n=${n} seed=${seed} keys=${useKeys} game finished`, g.phase === 'ended', `phase ${g.phase}, ${steps} steps`);
  check(`n=${n} seed=${seed} keys=${useKeys} every floor opened`, g.teams.every((t) => t.openedAt > 0), `${g.teams.filter((t) => !t.openedAt).length} still closed`);
  check(`n=${n} seed=${seed} every player fixed`, [...g.players.values()].every((p) => p.fixed));
  const slots = g.teams.map((t) => t.slot).sort((a, b) => a - b);
  check(`n=${n} seed=${seed} finishing slots are 1..T`, slots.every((s, i) => s === i + 1), slots.join(','));
  const helps = g.teams.reduce((a, t) => a + t.helps, 0);
  check(`n=${n} seed=${seed} cross-team help happened`, helps > 0);
  check(`n=${n} seed=${seed} someone is Best Neighbour`, g.board().bestNeighbour >= 0);
  check(`n=${n} seed=${seed} no swap sessions left open`, g.requests.size === 0);

  const world = JSON.stringify(g.world());
  const board = JSON.stringify(g.board());
  check(`n=${n} views contain no secret tokens`, !world.includes('secret-token') && !board.includes('secret-token'));
  return {
    steps,
    minutes: (clock.t - t0) / 60000,
    helps,
    teams: g.teams.length,
    sizes,
    worldKb: world.length / 1024,
    keysUsed: g.spares.length,
    strictShare: fixedAtRelax >= 0 ? (fixedAtRelax / n) * 100 : 100,
  };
}

console.log('players  teams  sizes     fixed-before-relax  finish-min  helps  keys-run-shelf  world-kB');
for (const n of SIZES) {
  let last: ReturnType<typeof runOne> | undefined;
  for (let seed = 1; seed <= 3; seed++) last = runOne(n, seed, false);
  const withKeys = runOne(n, 99, true);
  const l = last!;
  console.log(
    `${String(n).padEnd(8)} ${String(l.teams).padEnd(6)} ${`${Math.min(...l.sizes)}-${Math.max(...l.sizes)}`.padEnd(9)} ${`${l.strictShare.toFixed(0)}%`.padEnd(19)} ${l.minutes.toFixed(1).padEnd(11)} ${String(l.helps).padEnd(6)} ${String(withKeys.keysUsed).padEnd(15)} ${l.worldKb.toFixed(1)}`,
  );
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll simulation checks passed.');
process.exit(failures ? 1 : 0);
