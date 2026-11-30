/** Workflow test: intro cut-scene gating, authorized progression, and decision timer start rules. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Team } from '../shared/team';
import type { Story } from '../shared/types';

const here = path.dirname(fileURLToPath(import.meta.url));
const story = JSON.parse(fs.readFileSync(path.join(here, '../shared/story.json'), 'utf-8')) as Story;
const views = new Map<string, any>();
const team = new Team(
  story,
  'WFLO',
  { send: (pid, ev, p) => ev === 'state' && views.set(pid, p) },
  { decisionSeconds: 90, introSeconds: 6, botSkill: 0.7 },
);

const ids = ['p0', 'p1', 'p2', 'p3', 'p4'];
ids.forEach((id) => team.join(id, id));
const fails: string[] = [];
const check = (ok: boolean, msg: string) => !ok && fails.push(msg);

const leader = team.leaderId;
check(!!leader, 'leader not found on team state');
if (!leader) {
  console.error('WORKFLOW TEST FAILED:\n- ' + fails.join('\n- '));
  process.exit(1);
}

team.handle(leader, 'start', {});
check(team.phase === 'intro', 'start did not move to intro');
check(team.deadline === 0, 'intro should not run a timer');

const captain = ids.find((id) => views.get(id)?.you?.isCaptain);
check(!!captain, 'captain not found after start');
const outsider = ids.find((id) => id !== leader && id !== captain);
check(!!outsider, 'no non-captain/non-leader test player available');

if (captain && outsider) {
  team.handle(outsider, 'skip', {});
  check(team.phase === 'intro', 'unauthorized intro skip progressed the game');

  team.handle(captain, 'skip', {});
  check(team.phase === 'decision', 'authorized intro skip did not start first scene');
  check(team.deadline === 0, 'decision timer should be off before cut-scene completes');
  check(team.phaseSeconds === 90, 'decision phaseSeconds should be preset while waiting to start');

  const slotBeforeChoose = team.slot;
  const historyBeforeChoose = team.history.length;
  const advisor = ids.find((id) => id !== captain && views.get(id)?.you?.role && !views.get(id)?.you?.isCaptain);
  check(!!advisor, 'advisor not found for suggest-gating checks');

  if (advisor) {
    const advisorViewBefore = views.get(advisor);
    const optionId = advisorViewBefore?.node?.options?.[0]?.id;
    check(!!optionId, 'missing option id in decision view');
    if (optionId) {
      team.handle(advisor, 'suggest', { optionId });
      const advisorViewAfterSuggest = views.get(advisor);
      check(
        advisorViewAfterSuggest?.node?.options?.every((o: any) => !o.mine),
        'suggestion should be blocked before decision timer starts',
      );

      team.handle(captain, 'choose', { optionId });
      check(
        team.slot === slotBeforeChoose && team.history.length === historyBeforeChoose,
        'choose should be blocked before decision timer starts',
      );

      team.handle(outsider, 'skip', {});
      check(team.deadline === 0, 'unauthorized decision skip started timer');

      team.handle(captain, 'skip', {});
      check(team.deadline > 0, 'authorized decision skip did not start timer');

      team.handle(advisor, 'suggest', { optionId });
      const advisorViewAfterTimer = views.get(advisor);
      const ownPick = advisorViewAfterTimer?.node?.options?.find((o: any) => o.id === optionId)?.mine;
      check(ownPick === true, 'suggestion did not apply after timer started');

      team.handle(captain, 'choose', { optionId });
      if (team.phase === 'decision') {
        check(team.deadline === 0, 'next decision should re-enter pre-timer gated state');
      }
    }
  }
}

team.destroy();
if (fails.length) {
  console.error('WORKFLOW TEST FAILED:\n- ' + fails.join('\n- '));
  process.exit(1);
}
console.log('WORKFLOW TEST OK');
process.exit(0);
