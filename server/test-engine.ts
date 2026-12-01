/**
 * Rule-level tests for the Move-In Day engine. Run: npm run test:engine
 * Each test builds a small game, forces exact badges, and checks one rule.
 */
import { Game, CODE_LENGTH, type PlayerState } from '../shared/game';
import { planTeams, makeSetup, checkSetup, mulberry32 } from '../shared/setup';
import type { Toast } from '../shared/types';

let failures = 0;
let passed = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) passed++;
  else {
    failures++;
    console.log(`  FAIL ${name}${detail ? ': ' + detail : ''}`);
  }
}
function section(name: string) {
  console.log(name);
}

interface Ctx {
  g: Game;
  clock: { t: number };
  toasts: { pid: string; t: Toast }[];
  ids: string[];
}

const RELAX_AFTER = 120;

function newGame(n: number, teamSize = 2): Ctx {
  const clock = { t: 1_000_000 };
  const toasts: { pid: string; t: Toast }[] = [];
  const g = new Game(
    { world: () => {}, board: () => {}, me: () => {}, toast: (pid, t) => toasts.push({ pid, t }) },
    { now: () => clock.t, seed: 7, playSeconds: 600, keysAfterSeconds: 300, relaxAfterSeconds: RELAX_AFTER, minTeam: teamSize, maxTeam: teamSize, targetTeam: teamSize },
  );
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push(joined(g, `token-${i}`, `Player ${i}`).id);
  return { g, clock, toasts, ids };
}

function joined(g: Game, token: string, name: string): PlayerState {
  const r = g.join(token, name);
  if (!r.ok) throw new Error(r.error);
  return r.player;
}

/** A running game with everyone parked on dummy badges. Starts in the strict phase unless `relaxed`. */
function playing(n: number, teamSize = 2, relaxed = false): Ctx {
  const c = newGame(n, teamSize);
  must(c.g.createTeams({ min: teamSize, max: teamSize }));
  must(c.g.startPlay());
  for (const p of c.g.players.values()) set(p, 8, 9);
  if (relaxed) goRelaxed(c);
  return c;
}

function goRelaxed(c: Ctx) {
  c.clock.t += (RELAX_AFTER + 1) * 1000;
  c.g.tick();
}

function must(r: { ok: boolean; error?: string }) {
  if (!r.ok) throw new Error(r.error);
}
function set(p: PlayerState, hold: number, need: number) {
  p.hold = hold;
  p.need = need;
  p.fixed = hold === need;
}
/** n-th player of team t */
function member(g: Game, t: number, n = 0): PlayerState {
  return g.players.get(g.teams[t].members[n])!;
}
function codeOf(g: Game, a: PlayerState): string {
  return [...g.requests.values()].find((r) => r.from === a.id)!.code;
}
function reqOf(g: Game, a: PlayerState) {
  return [...g.requests.values()].find((r) => r.from === a.id)!;
}
/** The whole in-person flow: a starts, b enters the code, b confirms. Returns the first error. */
function swapVia(g: Game, a: PlayerState, b: PlayerState): { ok: boolean; error?: string } {
  const s = g.startSwap(a.id);
  if (!s.ok) return s;
  const req = reqOf(g, a);
  const e = g.enterCode(b.id, req.code);
  if (!e.ok) {
    g.cancel(a.id);
    return e;
  }
  return g.respond(b.id, req.id, true);
}

// ---------------------------------------------------------------- team planning
section('planTeams');
for (const [n, teams] of [[170, 12], [180, 13], [160, 11], [24, 2], [12, 1], [16, 1]] as const) {
  const p = planTeams(n);
  check(`${n} players -> ${teams} teams`, p.sizes.length === teams, `got ${p.sizes.length}`);
  check(`${n} players sizes sum`, p.sizes.reduce((a, b) => a + b, 0) === n);
  check(`${n} players sizes 12 to 16`, p.sizes.every((s) => s >= 12 && s <= 16), p.sizes.join(','));
  check(`${n} players sizes differ by at most 1`, Math.max(...p.sizes) - Math.min(...p.sizes) <= 1);
}
check('17 players cannot fit 12 to 16 and warns', !!planTeams(17).warning);
check('0 players gives no teams', planTeams(0).sizes.length === 0);

// ---------------------------------------------------------------- badge setup
section('makeSetup');
for (const [sizes, K] of [[[14, 14, 14, 14], 10], [[3, 3], 10], [[1, 1], 10], [[5, 4, 4], 3]] as const) {
  const teamOf: number[] = [];
  sizes.forEach((s, t) => { for (let i = 0; i < s; i++) teamOf.push(t); });
  const s = makeSetup(teamOf, K, mulberry32(3));
  check(`setup ${sizes.join('/')} invariants`, checkSetup(teamOf, s.types, s).length === 0, checkSetup(teamOf, s.types, s).join('; '));
}

// ---------------------------------------------------------------- lobby, demo, teams
section('lobby, demo, teams');
{
  const { g } = newGame(1);
  check('demo needs 2 players', !g.startDemo().ok);
  check('teams need 2 players', !g.createTeams().ok);
}
{
  const { g, clock, ids } = newGame(6);
  must(g.startDemo(90));
  check('demo phase', g.phase === 'demo');
  check('demo hands out badges', [...g.players.values()].every((p) => p.hold >= 0 && p.need >= 0 && p.hold !== p.need));
  check('demo has no teams', g.teams.length === 0 && [...g.players.values()].every((p) => p.team === -1));
  check('demo uses the strict rule', !g.relaxed());
  const late = joined(g, 'late-token', 'Late');
  check('late joiner during demo is a spectator', late.spectator);
  clock.t += 91_000;
  g.tick();
  check('demo ends back in the lobby', g.phase === 'lobby');
  check('demo wipes badges', [...g.players.values()].every((p) => p.hold === -1 && p.need === -1 && !p.fixed));
  check('demo spectator becomes a normal player again', !late.spectator);
  must(g.createTeams({ min: 2, max: 3 }));
  check('ready phase after teams', g.phase === 'ready');
  check('every player has a team', [...g.players.values()].every((p) => p.team >= 0));
  check('swaps are locked in ready', !g.startSwap(ids[0]).ok);
  check('listing is locked in ready', !g.post(ids[0], 0, 1).ok);
  check('joining after teams are made is spectator only', joined(g, 'z-token', 'Z').spectator);
  check('cannot create teams twice', !g.createTeams().ok);
  must(g.reopenLobby());
  check('reopen goes back to lobby with no teams', g.phase === 'lobby' && g.teams.length === 0);
}

// ---------------------------------------------------------------- strict then relaxed
section('strict rule first, relaxed after');
{
  const { g, clock } = playing(6);
  const a = member(g, 0), b = member(g, 1);
  check('game starts strict', !g.relaxed());
  set(a, 1, 2); // a needs 2
  set(b, 2, 5); // b holds 2 but needs 5: only a would be fixed
  const strictTry = swapVia(g, a, b);
  check('strict: a one-sided swap is refused', !strictTry.ok && /both of you/i.test(strictTry.error ?? ''), strictTry.error);
  check('strict: refused swap changed nothing', a.hold === 1 && b.hold === 2 && !a.fixed);
  set(b, 2, 1); // now b needs 1: mutual
  must(swapVia(g, a, b));
  check('strict: a mutual swap works and fixes both', a.fixed && b.fixed && a.hold === 2 && b.hold === 1);
  check('strict: cross-team mutual swap credits both teams', g.teams[a.team].helps === 1 && g.teams[b.team].helps === 1);

  const c = member(g, 2, 0), d = member(g, 3 % g.teams.length, 1);
  set(c, 1, 2);
  set(d, 2, 5);
  check('still strict just before the switch', !swapVia(g, c, d).ok);
  clock.t += (RELAX_AFTER + 1) * 1000;
  g.tick();
  check('relaxed after the set time', g.relaxed());
  check('ticker announces the relaxed rule', g.board().ticker.some((t) => /relaxed/i.test(t.text)));
  check('world and board report the relaxed rule', g.world().relaxed && g.board().relaxed);
  must(swapVia(g, c, d));
  check('relaxed: a one-sided swap fixes the asker only', c.fixed && !d.fixed && d.hold === 1);
  check('relaxed: help goes to the helper team only', d.team !== c.team ? g.teams[d.team].helps >= 1 : true);
}
{
  const { g } = playing(6);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 2, 5);
  check('not relaxed yet', !g.relaxed());
  must(g.hostAction('relax', {}));
  check('host can relax the rule early', g.relaxed());
  check('relaxing twice is refused', !g.hostAction('relax', {}).ok);
  must(swapVia(g, a, b));
  check('early relax lets one-sided swaps through', a.fixed);
}
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 3, 4);
  check('relaxed: a swap that helps nobody is still refused', !swapVia(g, a, b).ok);
}

// ---------------------------------------------------------------- codes
section('swap codes');
{
  const { g, toasts } = playing(8, 2, true);
  const a = member(g, 0), b = member(g, 1), c = member(g, 2);
  set(a, 1, 2);
  set(b, 2, 1);
  set(c, 5, 6);
  must(g.startSwap(a.id));
  const code = codeOf(g, a);
  check(`code has ${CODE_LENGTH} characters`, code.length === CODE_LENGTH, code);
  check('code uses only readable characters', /^[A-HJ-NP-Z2-9]+$/.test(code), code);
  check('only one swap open per player', !g.startSwap(a.id).ok);
  g.handle(a.id, 'start', {});
  check('refusal tells the player why', toasts.some((x) => x.pid === a.id && /already have a swap open/i.test(x.t.text)));
  check('own code is refused', !g.enterCode(a.id, code).ok);
  const me0 = g.me(a.id)!;
  check('asker sees the code and no partner yet', me0.outgoing?.code === code && !me0.outgoing.locked && me0.outgoing.get === -1);
  check('a code with the wrong length is refused', !g.enterCode(b.id, 'AB').ok);
  must(g.enterCode(b.id, code.toLowerCase().split('').join(' ')));
  const meB = g.me(b.id)!;
  check('entering the code gives b a confirm prompt', meB.incoming.length === 1 && meB.incoming[0].fromId === a.id && meB.incoming[0].fixesYou && meB.incoming[0].fixesThem);
  const meA = g.me(a.id)!;
  check('a sees that b entered the code', !!meA.outgoing?.locked && meA.outgoing.toName === b.name);
  check('the code works only once', !g.enterCode(c.id, code).ok);
  check('b cannot enter another code while confirming', !g.enterCode(b.id, 'ZZZZ').ok);
  check('only the person who entered the code can confirm', !g.respond(c.id, reqOf(g, a).id, true).ok);
  must(g.respond(b.id, reqOf(g, a).id, true));
  check('confirming completes the swap', a.fixed && b.fixed);
  check('sessions are cleared after a swap', g.requests.size === 0);
}
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 2, 1);
  must(g.startSwap(a.id));
  must(g.enterCode(b.id, codeOf(g, a)));
  must(g.respond(b.id, reqOf(g, a).id, false));
  check('declining cancels the swap and changes nothing', g.requests.size === 0 && a.hold === 1 && b.hold === 2);
  must(g.startSwap(a.id));
  must(g.cancel(a.id));
  check('cancel clears the session', g.requests.size === 0);
}
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 3, 4);
  must(g.startSwap(a.id));
  const code = codeOf(g, a);
  const bad = g.enterCode(b.id, code);
  check('a code for a swap that helps nobody is refused', !bad.ok);
  check('and the code stays open for the right person', g.requests.size === 1 && !reqOf(g, a).to);
  const right = member(g, 2);
  set(right, 2, 7);
  must(g.enterCode(right.id, code));
  check('the right person can still use it', reqOf(g, a).to === right.id);
}
{
  const { g, clock } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 2, 1);
  must(g.startSwap(a.id));
  const code = codeOf(g, a);
  clock.t += 121_000;
  g.tick();
  check('an unused code expires after 2 minutes', g.requests.size === 0);
  check('an expired code no longer works', !g.enterCode(b.id, code).ok);
  must(g.startSwap(a.id));
  must(g.enterCode(b.id, codeOf(g, a)));
  clock.t += 46_000;
  g.tick();
  check('a swap not confirmed in 45 seconds expires', g.requests.size === 0 && a.hold === 1);
}
{
  const { g, clock } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 2, 1);
  must(g.startSwap(a.id));
  let last = '';
  for (let i = 0; i < 5; i++) last = (g.enterCode(b.id, `W${i}ZZ`) as { error?: string }).error ?? '';
  check('five wrong codes lock the player out', /wait/i.test(last), last);
  check('locked players cannot enter even the right code', !g.enterCode(b.id, codeOf(g, a)).ok);
  clock.t += 31_000;
  g.tick();
  // a's original code may have expired meanwhile; make sure a has a fresh one open
  if (!g.requests.size) must(g.startSwap(a.id));
  check('the lock ends after 30 seconds', g.enterCode(b.id, codeOf(g, a)).ok);
}
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 2, 1);
  must(g.startSwap(a.id));
  must(g.enterCode(b.id, codeOf(g, a)));
  set(b, 7, 5); // b's badge changed after entering the code, and nobody gains now
  check('confirming after badges changed is refused', !g.respond(b.id, reqOf(g, a).id, true).ok);
  check('and the swap is dropped', g.requests.size === 0);
}
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 1);
  check('a done player cannot start a swap', !g.startSwap(a.id).ok);
  set(b, 2, 1);
  const x = member(g, 2);
  set(x, 1, 2);
  must(g.startSwap(x.id));
  check('a done player cannot enter a code', !g.enterCode(a.id, codeOf(g, x)).ok);
}
{
  // many players open swaps at once: every code must be unique
  const { g } = playing(40, 2, true);
  for (const p of g.players.values()) {
    set(p, 1, 2);
    must(g.startSwap(p.id));
  }
  const codes = new Set([...g.requests.values()].map((r) => r.code));
  check('every open code is unique', codes.size === g.requests.size && g.requests.size === 40);
}

// ---------------------------------------------------------------- marketplace listings
section('marketplace');
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1);
  set(a, 1, 2);
  set(b, 2, 1);
  check('a listing must match your real badges', !g.post(a.id, 2, 1).ok);
  check('nothing is listed after a failed post', g.world().listings.length === 0);
  must(g.post(a.id, 1, 2));
  check('a matching post is listed', g.world().listings.some((l) => l[0] === a.id && l[1] === 1 && l[2] === 2));
  check('your own view shows you are listed', g.me(a.id)!.listed?.hold === 1);
  check('players who did not post are not listed', !g.world().listings.some((l) => l[0] === b.id));
  check('the public player table never carries needs', g.world().players.every((r) => r.length === 7));
  must(g.unpost(a.id));
  check('you can leave the marketplace', g.world().listings.length === 0);
  must(g.post(a.id, 1, 2));
  must(g.post(b.id, 2, 1));
  must(swapVia(g, a, b));
  check('listings disappear after a swap', g.world().listings.length === 0);
  const c = member(g, 2);
  set(c, 4, 5);
  must(g.post(c.id, 4, 5));
  set(c, 5, 5);
  check('fixed players drop out of the listing table', g.world().listings.length === 0);
}

// ---------------------------------------------------------------- stale sessions and expiry
section('stale sessions');
{
  const { g } = playing(8, 2, true);
  const a = member(g, 0), b = member(g, 1), c = member(g, 2);
  set(a, 1, 2);
  set(c, 1, 2);
  set(b, 2, 5);
  must(g.startSwap(a.id));
  must(g.startSwap(c.id));
  must(g.enterCode(b.id, codeOf(g, a)));
  check('b cannot take a second swap while confirming', !g.enterCode(b.id, codeOf(g, c)).ok);
  must(g.respond(b.id, reqOf(g, a).id, true));
  check('after b swaps, c can still use its own code with someone else', g.requests.size === 1);
  check('only one of two competing askers was fixed', Number(a.fixed) + Number(c.fixed) === 1);
}

// ---------------------------------------------------------------- Master Keys and Spare shelf
section('Master Keys and Spare shelf');
{
  const { g, clock } = playing(8, 4); // 2 teams of 4
  const t0 = g.teams[0];
  set(g.players.get(t0.members[0])!, 4, 4);
  check('no keys before release', t0.keys === 0 && !g.keysReleased);
  clock.t += 301_000;
  g.tick();
  check('keys release automatically', g.keysReleased);
  check('keys = ceil(unfixed / 3), team with 3 unfixed gets 1', t0.keys === 1, `got ${t0.keys}`);
  check('keys = ceil(unfixed / 3), team with 4 unfixed gets 2', g.teams[1].keys === 2, `got ${g.teams[1].keys}`);
  check('keys cannot be released twice', !g.releaseKeys().ok);
  const user = g.players.get(t0.members[1])!;
  const stuck = g.players.get(t0.members[2])!;
  const outsider = member(g, 1, 0);
  set(stuck, 6, 7);
  check('keys cannot cross teams', !g.useKey(outsider.id, stuck.id).ok);
  must(g.useKey(user.id, stuck.id));
  check('key fixes the teammate', stuck.fixed && stuck.hold === 7);
  check('key is spent', t0.keys === 0);
  check('old badge goes to the shelf', g.spares.length === 1 && g.spares[0].badge === 6);
  check('no keys left means no more fixes', !g.useKey(user.id, g.players.get(t0.members[3])!.id).ok);
  const needer = member(g, 1, 1);
  set(needer, 3, 6);
  const spareId = g.spares[0].id;
  must(g.claim(needer.id, spareId));
  check('claim fixes the claimer', needer.fixed && needer.hold === 6);
  check('claimer leaves their old badge on the shelf', g.spares[0].badge === 3);
  const wrong = member(g, 1, 2);
  set(wrong, 0, 1);
  check('cannot claim a badge you do not need', !g.claim(wrong.id, spareId).ok);
}

// ---------------------------------------------------------------- completion and slots
section('completion, slots and the end');
{
  const { g, clock } = playing(6); // 3 teams of 2, strict phase, mutual swaps only
  const [t0, t1, t2] = g.teams;
  const a = member(g, 1, 0), b = member(g, 1, 1);
  set(a, 1, 2);
  set(b, 2, 1);
  clock.t += 5000;
  must(swapVia(g, a, b));
  check('team opens when its last member is fixed', t1.openedAt > 0 && t1.slot === 1);
  const c = member(g, 0, 0), d = member(g, 0, 1);
  set(c, 1, 2);
  set(d, 2, 1);
  clock.t += 5000;
  must(swapVia(g, c, d));
  check('second team takes slot 2', t0.slot === 2 && t1.slot === 1);
  check('game still running', g.phase === 'play');
  const board1 = g.board();
  check('board ranks finished floors first, by slot', board1.teams[0].id === t1.id && board1.teams[1].id === t0.id);
  const e = member(g, 2, 0), f = member(g, 2, 1);
  set(e, 1, 2);
  set(f, 2, 1);
  must(swapVia(g, e, f));
  check('game ends when every floor is open', g.phase === 'ended' && t2.slot === 3);
  check('no actions after the end', !g.startSwap(a.id).ok);
}
{
  const { g, clock } = playing(6);
  clock.t += 601_000;
  g.tick();
  check('game ends when time runs out', g.phase === 'ended');
  must(g.reopenLobby());
  check('new game returns to the lobby with the same players', g.phase === 'lobby' && g.players.size === 6);
}
{
  const { g } = playing(6);
  must(g.hostAction('end', {}));
  check('host can end the game', g.phase === 'ended');
}

// ---------------------------------------------------------------- Best Neighbour
section('Best Neighbour');
{
  const { g, clock } = playing(8, 2, true); // 4 teams, relaxed so one-sided help counts
  check('nobody leads before any help', g.board().bestNeighbour === -1);
  const help = (helperTeam: number, askerTeam: number) => {
    const helper = member(g, helperTeam, 0);
    const asker = member(g, askerTeam, 0);
    set(asker, 1, 2);
    set(helper, 2, 5);
    clock.t += 1000;
    must(swapVia(g, asker, helper));
    set(helper, 8, 9);
  };
  help(0, 1);
  check('first helper leads', g.board().bestNeighbour === 0);
  help(2, 1);
  check('a tie goes to the team that got there first', g.board().bestNeighbour === 0);
  help(2, 3);
  check('more helps take the lead', g.board().bestNeighbour === 2);
  check('ticker announced the lead change', g.board().ticker.some((x) => x.kind === 'lead' && /Floor 3/.test(x.text)));
}

// ---------------------------------------------------------------- absent players
section('absent players');
{
  const { g } = playing(4);
  const p = member(g, 0, 0);
  set(p, 3, 4);
  must(g.markAbsent(p.id));
  check('absent player is auto-fixed and flagged', p.fixed && p.absent && p.hold === 4);
  check('their old badge is on the shelf', g.spares.some((s) => s.badge === 3));
  check('unknown player is refused', !g.markAbsent('nobody').ok);
}

// ---------------------------------------------------------------- views and privacy
section('views and privacy');
{
  const { g } = newGame(3);
  const names = new Set<string>();
  const first = joined(g, 'tok_x1', 'Sam');
  joined(g, 'tok_x2', 'Sam');
  joined(g, 'tok_x3', '  ');
  for (const p of g.players.values()) names.add(p.name);
  check('duplicate names get a number', names.has('Sam') && names.has('Sam 2'));
  check('empty name becomes Colleague', names.has('Colleague'));
  const again = joined(g, 'tok_x1', 'Other');
  check('rejoin by token keeps the same player', again === first && g.players.size === 6 && again.name === 'Sam');
  const json = JSON.stringify(g.world()) + JSON.stringify(g.board()) + JSON.stringify(g.me(first.id));
  check('secret tokens never appear in any view', !json.includes('tok_') && !json.includes('token-'));
}
{
  const { g } = playing(6, 2, true);
  const a = member(g, 0), b = member(g, 1), c = member(g, 2);
  set(a, 1, 2);
  set(b, 2, 5);
  must(g.startSwap(a.id));
  const code = codeOf(g, a);
  check('a bystander never sees the code', !JSON.stringify(g.me(c.id)).includes(code) && !JSON.stringify(g.world()).includes(code) && !JSON.stringify(g.board()).includes(code));
  must(g.enterCode(b.id, code));
  const meB = g.me(b.id)!;
  check('target sees who it fixes after entering the code', meB.incoming[0].fixesThem && !meB.incoming[0].fixesYou);
  check('the code is not in the target view either', !JSON.stringify(meB).includes(code));
}

console.log(`\n${passed} checks passed, ${failures} failed.`);
process.exit(failures ? 1 : 0);
