// Public help text. Nothing here is secret, so it is safe to ship in the browser bundle.
// Edit HELP_CONTACT to tell players where to reach a human on the day.
export const HELP_CONTACT = 'Ask one of the event organizers in the room.';

export interface FaqItem {
  q: string;
  a: string;
}
export interface FaqGroup {
  title: string;
  items: FaqItem[];
}

export const FAQ: FaqGroup[] = [
  {
    title: 'Getting started',
    items: [
      {
        q: 'What is this game?',
        a: 'Move-In Day. The company is moving into a new campus and the access badges got mixed up. Everyone holds the wrong badge. You need one specific badge, and so does everyone else. Swap and help each other until your whole team has the right ones. Then your floor opens.',
      },
      {
        q: 'How do I join?',
        a: 'Scan the QR code on the big screen, type your name and tap Join. Then wait. The host creates the teams when everyone is in, and your phone shows your team and badges when the game starts.',
      },
      {
        q: 'How long does it take?',
        a: 'About 30 minutes in total, including the explanation and a short practice round called the Demo. The main game runs about 18 minutes.',
      },
      {
        q: 'What is the Demo?',
        a: 'A 90 second practice round before the real game. It uses the same screens with only 3 badge colours and no teams. Nothing in it counts. Use it to try sending and accepting a swap.',
      },
    ],
  },
  {
    title: 'Playing',
    items: [
      {
        q: 'What do the three tabs show?',
        a: 'Me: the badge you hold and the badge you need. Team: your teammates and the badge each of them holds right now. Market: enter the marketplace by saying which badge you hold and which you need. The table lists everyone who did the same, with their badges. Filter it by badge colour or search a name.',
      },
      {
        q: 'How do I swap?',
        a: 'Find someone in the marketplace and walk over to them. One of you taps Start a swap on the bottom bar and reads out the 4 character code. The other taps Enter a code and types it. They see what they give and get, then tap Confirm. The code stays the same until the swap is done, and expires after 2 minutes if nobody uses it.',
      },
      {
        q: 'Does the other person have to gain from the swap?',
        a: 'It depends on the time. For the first 10 minutes, both of you must end up with the badge you need, so only perfect matches work. After that, relaxed swaps start: it is enough if one of you gets the right badge. If you are only helping, the prompt says so. You still get their wrong badge back, and helping people on other teams earns your team Best Neighbour points.',
      },
      {
        q: 'What is a Master Key?',
        a: 'Some people end up stuck, for example in a three-way chain no one can see. Partway through the game each team that still has people waiting gets a few Master Keys. Any teammate can tap Use Key next to a stuck teammate on the Team tab to fix them. Their old badge goes to the Spare shelf in the Market, where anyone who needs it can claim it.',
      },
      {
        q: 'What is Best Neighbour?',
        a: 'An award for the team that helps other teams most. Each swap that leaves a player from another team with the badge they needed counts for your team. Watch the leaderboard on the big screen.',
      },
      {
        q: 'I am done. What now?',
        a: 'You cannot swap any more because you hold the right badge. Help your team by pointing people to who has what. When every teammate is done your floor opens and the leaderboard shows your place.',
      },
    ],
  },
  {
    title: 'Something went wrong',
    items: [
      {
        q: 'My phone locked or I closed the page',
        a: 'Open the page again in the same browser. You get your seat, team and badge back automatically.',
      },
      {
        q: 'I joined late and have no badge',
        a: 'If you join after teams are created you can watch the leaderboard but you cannot play. Tell the host. They can start a new round.',
      },
      {
        q: 'My swap code stopped working',
        a: 'A code works once. It also expires after 2 minutes, or if the person who made it started a new swap or swapped with someone else. Wrong codes are counted: after 5 in a row you wait 30 seconds. Ask the other person to tap Start a swap again.',
      },
      {
        q: 'The page looks stuck',
        a: 'Check your connection. If you see Reconnecting at the top, wait a few seconds. If it does not clear, reload the page.',
      },
      {
        q: 'I still need help',
        a: HELP_CONTACT,
      },
    ],
  },
];

/** A short "right now" tip for the current screen, shown at the top of the help sheet. */
export function tipFor(phase: string, fixed: boolean, spectator: boolean): string {
  if (spectator) return 'You joined after teams were made, so you can watch but not play. Follow the leaderboard on the big screen.';
  if (phase === 'lobby') return 'You are in. Wait here until the host starts the demo or creates the teams.';
  if (phase === 'demo') return 'This is the practice round. Enter the marketplace, find someone who holds your badge, then swap with a code. Nothing here counts.';
  if (phase === 'ready') return 'Teams are ready. Find your teammates in the room. The host will start the game soon.';
  if (phase === 'play') return fixed ? 'You are done. Help your teammates find who holds what.' : 'Enter the marketplace, find someone who holds the badge you need and needs yours, then swap with a code.';
  if (phase === 'ended') return 'The game is over. Check the big screen for the final standings.';
  return '';
}
