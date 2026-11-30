// Public help text. Nothing here is secret, so it is safe to ship in the browser bundle.
// Edit HELP_CONTACT to tell players where to reach a human on the day.
export const HELP_CONTACT = 'Message the event organizers in the event channel and share your team code.';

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
        a: 'This is a 20-minute team simulation. Your team makes up to ten choices. One player is the Decision Lead and makes the final choice each round. The other four are leads (Strategy, Operations, Risk & Quality, Stakeholder) who each see a private clue.',
      },
      {
        q: 'How do I join my team?',
        a: 'Enter your name. If your teammate already made a team, enter their 4-letter code and tap Join team. If no team exists yet, tap Create a new team and share the code. A team can have up to 5 people.',
      },
      {
        q: 'We are in different places. Can we still play?',
        a: 'Yes. The game works on phones, so you can join from anywhere. Everyone should be online at the same time because the game runs live for about 20 minutes. Use quick Team messages to sync, and use your normal call app to talk.',
      },
      {
        q: 'When does the game start?',
        a: 'The game starts when the team creator taps Start. The lobby has no time limit, so wait until everyone is ready. The next screen shows your role.',
      },
      {
        q: 'What if someone has not turned up?',
        a: 'You can start with fewer than five people. Clues from missing roles are shared across the leads who are present. The leader can also add practice teammates to fill empty seats.',
      },
    ],
  },
  {
    title: 'Playing',
    items: [
      {
        q: 'What do I do as a lead (Strategy, Operations, Risk & Quality, or Stakeholder)?',
        a: 'Read your private clue each round. Tap Publish to team to share it in the Team tab, or read it out on your call. Read what others share, then tap the option you recommend. You can change your recommendation before the Decision Lead commits.',
      },
      {
        q: 'What do I do as the Decision Lead?',
        a: 'You do not get private clues, so ask leads to share theirs. When ready, pick an option and commit it. Only the Decision Lead can make the final choice.',
      },
      {
        q: 'Who can see my clue?',
        a: 'Only you can see it until you tap Publish to team. After that, your team can read it in the Team tab. The game does not reveal the correct option directly.',
      },
      {
        q: 'What happens when the timer runs out?',
        a: 'The game picks the option with the most lead recommendations. If no one recommended anything, it picks randomly. Watch the timer bar at the top of each decision.',
      },
      {
        q: 'Is there a right answer?',
        a: 'Some paths end well and some do not. Clues point toward stronger choices, but no single clue gives away the answer. Teams that share and compare clues do best.',
      },
      {
        q: 'What does "Decision 4 of 10" mean?',
        a: 'A full run has ten decisions. Some routes end early if the team makes a bad turn. At the end, you get a short summary of what mattered most.',
      },
    ],
  },
  {
    title: 'Something went wrong',
    items: [
      {
        q: 'My phone locked, lost signal, or I closed the page',
        a: 'Open the game again in the same browser on the same phone and tap Rejoin team on the first screen. If that does not appear, enter your name and team code and tap Join team. You should get your seat and role back.',
      },
      {
        q: 'It says the team code is wrong or the team is full',
        a: 'Double-check the 4-letter code with your teammate. Teams can have up to 5 people, so a sixth player needs a different team.',
      },
      {
        q: 'The Decision Lead dropped out',
        a: 'If the Decision Lead stays disconnected, the game gives final-decision control to the next connected teammate and notifies everyone in Team. If the original Decision Lead comes back, they rejoin as a lead.',
      },
      {
        q: 'The page looks stuck or the timer froze',
        a: 'Check your connection. If you see Reconnecting at the top, wait a few seconds. If it does not clear, reload the page and rejoin your team.',
      },
      {
        q: 'Do I need to install anything?',
        a: 'No install is needed. It runs in your phone browser. Set auto-lock longer than usual, or keep the screen awake, so the game does not sleep mid-round.',
      },
      {
        q: 'I still need help',
        a: HELP_CONTACT,
      },
    ],
  },
];

/** A short "right now" tip for the current screen, shown at the top of the help sheet. */
export function tipFor(phase: string, isCaptain: boolean, isLeader: boolean): string {
  if (phase === 'lobby') return isLeader ? 'You created this team. Share the code, wait for everyone, then tap Start.' : 'Wait here until the team leader taps Start. Use Team messages to agree when to begin.';
  if (phase === 'intro') return 'Read your goal and role card. The game continues automatically, or the Decision Lead can skip ahead.';
  if (phase === 'decision') return isCaptain ? 'Ask leads to share clues, read what they publish, then choose and commit an option.' : 'Share your clue, read other clues, then recommend an option.';
  if (phase === 'ending') return 'The game is over. Read the summary, then leave the team or start again with a new team.';
  return '';
}
