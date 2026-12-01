/**
 * Team sizing and badge setup. Pure functions, no I/O, so the simulator can test them hard.
 *
 * Invariants makeSetup guarantees (checked by checkSetup):
 *   1. Conservation: for every badge type, the number held equals the number needed.
 *   2. Nobody starts correct: hold != need for everyone.
 *   3. Balanced: each badge type is needed by N/K players (+/- 1).
 *   4. Mixed difficulty: about `internalShare` of each team can be fixed by a teammate,
 *      the rest need badges that start on other teams.
 *   5. No team can sort itself out: the multiset of a team's holds differs from its needs.
 */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: readonly T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface TeamPlan {
  sizes: number[];
  warning?: string;
}

/**
 * Choose how many teams to make. Prefers team sizes inside [min, max] with the average
 * closest to `target`. Falls back (with a warning) when N cannot fit the range.
 */
export function planTeams(n: number, min = 12, max = 16, target = 14): TeamPlan {
  if (n <= 0) return { sizes: [] };
  let teams = 0;
  let warning: string | undefined;
  const lo = Math.ceil(n / max);
  const hi = Math.floor(n / min);
  if (lo <= hi) {
    let best = Infinity;
    for (let t = lo; t <= hi; t++) {
      const d = Math.abs(n / t - target);
      if (d < best) {
        best = d;
        teams = t;
      }
    }
  } else {
    teams = Math.max(1, Math.min(n, Math.round(n / target)));
    warning = `${n} players cannot be split into teams of ${min} to ${max}. Making ${teams} team${teams === 1 ? '' : 's'} of about ${Math.round(n / teams)} instead.`;
  }
  const base = Math.floor(n / teams);
  const extra = n % teams;
  const sizes = Array.from({ length: teams }, (_, i) => base + (i < extra ? 1 : 0));
  return { sizes, warning };
}

export interface Setup {
  need: number[];
  hold: number[];
  /** how many players were set up so a teammate can fix them */
  internal: number;
  /** number of distinct badge types actually used (min of K and the player count) */
  types: number;
}

type Ok = (i: number, src: number) => boolean;

/** Deal `ids` a source each (a permutation of `ids`) such that ok(i, source) holds. Null if repair fails. */
function assign(ids: number[], ok: Ok, rnd: () => number): number[] | null {
  const n = ids.length;
  const src = shuffle(ids, rnd);
  const limit = n * 40;
  for (let iter = 0; iter < limit; iter++) {
    const start = Math.floor(rnd() * n);
    let bad = -1;
    for (let o = 0; o < n; o++) {
      const k = (start + o) % n;
      if (!ok(ids[k], src[k])) {
        bad = k;
        break;
      }
    }
    if (bad < 0) return src;
    let fixed = false;
    for (let tries = 0; tries < n * 3 && !fixed; tries++) {
      const j = Math.floor(rnd() * n);
      if (j !== bad && ok(ids[bad], src[j]) && ok(ids[j], src[bad])) {
        [src[bad], src[j]] = [src[j], src[bad]];
        fixed = true;
      }
    }
    if (!fixed) return null;
  }
  return null;
}

function teamMultisetsDiffer(teamOf: number[], need: number[], hold: number[], K: number): boolean {
  const T = Math.max(-1, ...teamOf) + 1;
  for (let t = 0; t < T; t++) {
    const a = new Array<number>(K).fill(0);
    const b = new Array<number>(K).fill(0);
    teamOf.forEach((tt, i) => {
      if (tt === t) {
        a[need[i]]++;
        b[hold[i]]++;
      }
    });
    if (a.every((x, i) => x === b[i])) return false;
  }
  return true;
}

export function checkSetup(teamOf: number[], K: number, s: { need: number[]; hold: number[] }): string[] {
  const problems: string[] = [];
  const N = teamOf.length;
  const heldCount = new Array<number>(K).fill(0);
  const needCount = new Array<number>(K).fill(0);
  for (let i = 0; i < N; i++) {
    if (s.need[i] < 0 || s.need[i] >= K || s.hold[i] < 0 || s.hold[i] >= K) {
      problems.push(`player ${i} has a badge out of range`);
      continue;
    }
    heldCount[s.hold[i]]++;
    needCount[s.need[i]]++;
    if (s.hold[i] === s.need[i]) problems.push(`player ${i} starts with the badge they need`);
  }
  for (let k = 0; k < K; k++) if (heldCount[k] !== needCount[k]) problems.push(`badge ${k}: held ${heldCount[k]} but needed ${needCount[k]}`);
  const used = needCount.filter((c) => c > 0);
  if (used.length && Math.max(...needCount) - Math.min(...needCount) > 1) problems.push('needs are not balanced across badge types');
  return problems;
}

/**
 * Build needs and holds. `teamOf[i]` is the team index of player i (use any grouping for the demo).
 * Tries the full rules first, then relaxes (and reports nothing) only when the group is too small.
 */
export function makeSetup(teamOf: number[], K: number, rnd: () => number, internalShare = 0.4): Setup {
  const N = teamOf.length;
  if (N < 2) throw new Error('Need at least 2 players to set up badges.');
  const types = Math.max(2, Math.min(K, N));
  const T = Math.max(0, ...teamOf) + 1;
  const members: number[][] = Array.from({ length: T }, () => []);
  teamOf.forEach((t, i) => members[t].push(i));

  // 1. Needs: a running counter hands out types so every type is needed by N/K players
  //    and each team sees a spread of different needs.
  const need = new Array<number>(N).fill(0);
  let c = Math.floor(rnd() * types);
  for (const m of members) {
    for (const i of shuffle(m, rnd)) need[i] = c++ % types;
  }

  // 2. Holds.
  for (let attempt = 0; attempt < 300; attempt++) {
    const tier = attempt < 150 ? 0 : attempt < 250 ? 1 : 2; // 0 full rules, 1 no cross-team rule, 2 holds != needs only
    const sub = new Set<number>();
    const src = new Array<number>(N).fill(-1);
    let okSub = true;
    if (tier < 2 && internalShare > 0) {
      for (const m of members) {
        const count = Math.round(m.length * internalShare);
        if (count < 2) continue;
        const pick = shuffle(m, rnd).slice(0, count);
        const got = assign(pick, (i, s) => need[s] !== need[i], rnd);
        if (!got) {
          okSub = false;
          break;
        }
        pick.forEach((i, k) => {
          src[i] = got[k];
          sub.add(i);
        });
      }
    }
    if (!okSub) continue;
    const rest: number[] = [];
    for (let i = 0; i < N; i++) if (!sub.has(i)) rest.push(i);
    const got = assign(rest, (i, s) => need[s] !== need[i] && (tier >= 1 || teamOf[s] !== teamOf[i]), rnd);
    if (!got) continue;
    rest.forEach((i, k) => (src[i] = got[k]));
    const hold = src.map((s) => need[s]);
    if (tier < 2 && !teamMultisetsDiffer(teamOf, need, hold, types)) continue;
    if (checkSetup(teamOf, types, { need, hold }).length) continue;
    return { need, hold, internal: sub.size, types };
  }
  throw new Error('Could not build a valid badge setup for this group.');
}
