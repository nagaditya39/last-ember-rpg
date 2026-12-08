# Volunteer Briefing: Move-In Day

Use this as a short training sheet for volunteers helping players during the event. The current app is a cooperative, in-person badge-swapping game called **Move-In Day**; it is not the older RPG prototype in `dev/archive/`.

## The game in 30 seconds

The company is moving to a new campus, but everyone has the wrong digital access badge on their phone. Each player needs a different badge. Players find people, exchange their badges through the app, and help their team (“floor”) get every member fixed. Floors that finish first get the top finishing slots. Helping another floor can earn **Best Neighbour** for your floor.

The badges are digital: players do not need to bring or physically exchange anything. The in-person meeting and spoken swap code make the exchange deliberate.

## What players do

1. Scan the QR code, enter a name, and wait in the lobby.
2. After teams are created, find their floor and teammates.
3. When the host starts the game, check **Me** for the badge held and the badge needed.
4. Optionally enter the **Market** and accurately list those two badges. Only listed players appear there. The list can be filtered by badge, name, or people they can swap with under the current rule.
5. Meet a player in person and complete a swap:
   - Either player taps **Start a swap** and reads the four-character code aloud.
   - The other taps **Enter a code**, types it, checks the give/get preview, and taps **Confirm swap**.
6. Repeat until fixed. A fixed player cannot swap again, but can help teammates find matches. When every player on a floor is fixed, that floor opens.

The game has ten badge types, each identified by a colour, shape, and name. Each player’s current badge and target are on their own **Me** tab.

## The rules volunteers need to know

- **Strict phase:** by default, for the first 10 minutes of play, both players must receive the badge they need. The trade must be a perfect match.
- **Relaxed phase:** by default, after 10 minutes, a swap is allowed if at least one player gets the badge they need. The other player gets the first player’s now-unneeded badge and may still need help later. Fixed players never swap.
- **Demo:** optional 90-second practice round, with fewer badge types and no teams. It does not count toward the real game.
- **Swap code:** usable once; expires after 2 minutes unused or 45 seconds after entry if not confirmed. Five wrong codes in a row temporarily locks code entry for 30 seconds.
- **Marketplace:** opt-in, not a required step. The app verifies the listed badges. Listings disappear after a player swaps or is fixed.
- **Master Keys:** default release is minute 12. Each team still needing help gets keys; a teammate can use one from the **Team** tab to fix a player. That player’s old badge goes to the **Spare shelf**. A player who needs a badge on the shelf can claim it, putting their old badge on the shelf in return.
- **Best Neighbour:** a team gets credit when a cross-team swap fixes a player from another team. It is not simply a count of all cross-team swaps.
- **Late arrivals:** after teams are created, new joiners can watch but cannot play in that round.
- **Timing:** typical event is about 30 minutes end-to-end: briefing/joining, optional demo, team formation, then about 18 minutes of play. The host can adjust timings.

## A simple volunteer script

> “Check **Me**: what badge do you hold, and what badge do you need? If you’re not listed, go to **Market** and enter those exact badges. Find someone who can help under the rule shown at the top. Meet them in person: one starts a swap and reads the code; the other enters it, checks the preview, and confirms. If you’re already fixed, help your floor find its remaining matches.”

For the first ten minutes, add: “Both of you must get the badge you need.” When the app or host announces relaxed swaps, say: “Now only one of you needs to get the right badge; the other may still need another trade.”

## Fastest way to unblock someone

Use the same short check each time; avoid taking over the phone or guessing:

1. **Ask:** “What do you hold, what do you need, and what does the rule banner say?”
2. **Check connection:** if the header says **Reconnecting…**, wait briefly. If it stays that way, reload the player page in the same browser. The saved browser identity should restore their seat. Do not tell them to clear browser data or use **Leave** as a troubleshooting step.
3. **Check listing:** if they want others to find them, confirm they entered the marketplace and used the badges shown on **Me**. A listing is optional; the Me screen works without one.
4. **Find a viable partner:**
   - Strict: partner holds this player’s needed badge **and** needs this player’s held badge.
   - Relaxed: either of those conditions is enough. A one-sided match helps one person; the other is not fixed.
   - Use **Only people I can swap with right now** to filter the Market. If there is no suitable person, clear filters and search again later; players may need to coordinate across floors.
5. **Check the code flow:** starter shows code; partner enters it; partner reviews the exact give/get and confirms. If it fails, get a fresh code rather than repeatedly guessing.
6. **If fixed:** stop trying to swap. Help teammates locate who holds needed badges. After keys are released, a teammate can use a key; a matching Spare shelf badge can be claimed by an unfixed player.

### Common cases and response

| What the player reports | Volunteer response |
| --- | --- |
| “I don’t know what I need.” | Open **Me** and point to the “You need” badge. |
| “Nobody can see me in Market.” | Enter the marketplace; verify hold/need against **Me**. Only listed players appear. |
| “This person won’t work.” | Read the strict/relaxed banner and compare both players’ hold/need. The “Only people I can swap with right now” filter can help. |
| “The code is wrong/expired.” | Check both phones are on the current swap, read the code carefully, and have the starter tap **Start a swap** again. Don’t share it remotely. |
| “I entered a code but nothing happened.” | The person who entered it must review the preview and tap **Confirm swap** before the 45-second prompt expires. |
| “I already got my badge.” | They are fixed and cannot swap; ask them to help find a match for someone still waiting. |
| “I joined after teams were made.” | They can watch but cannot play in this round; tell the event host. Do not promise they can be added mid-game. |
| “My page is stuck/offline.” | Wait a few seconds for reconnect, then reload in the same browser. If still offline, alert the event host/tech volunteer. |
| “Someone left and their floor is blocked.” | Tell the host. Only the host can mark a player absent; that fixes them automatically and moves their old badge to the Spare shelf. |
| “We need more time / a rule change.” | Tell the host. Only the host can relax swaps early, release keys early, or end the game. |

## Volunteer roles and boundaries

- **Greeter:** help players scan the QR code, enter a name, and stay in the waiting room.
- **Floor helper:** orient players to their Me/Team/Market tabs, help them locate a viable partner, and keep the floor moving.
- **Roamer/tech helper:** handle connection, browser reload, code-entry, and general app questions; escalate persistent issues.
- **Host:** controls demo, team creation, game start, timing/rule changes, Master Keys, absent players, and ending/resetting the game. Keep the host key and host link private. Volunteers should not use host controls unless explicitly assigned by the host.

Do not promise that a team can finish using only its own members: badge setups are designed to require cross-team help. Do not advise players to restart the server; game state is held in server memory, and a restart ends the event. There is no pause control.

## Host handoff: report facts, not guesses

When escalating, give the host:

- player’s exact name as shown in the app and floor, if known;
- whether the phone says **Reconnecting…** or shows an error;
- what they were trying to do (join, list, enter code, confirm, claim a spare);
- the exact message shown and whether it happens again after one reload.

Avoid sending the host key, a keyed host URL, or screenshots containing them in group chats.

## Before players arrive

- Know the player QR/link and the person acting as host.
- Confirm players can reach the app on the event network.
- Practice explaining the hold/need badges and the two-person code flow.
- Make sure volunteers know where to find the **Me**, **Team**, and **Market** tabs.
- Agree who handles technical escalations so several volunteers do not all troubleshoot the same person.

## During the event: efficiency habits

- Ask the player to show the screen and read the hold/need pair; this is faster than a long explanation.
- Direct them to one next action, then let them do it themselves.
- Check the live rule banner before recommending a partner.
- Keep players moving and talking across floors; the Market is a finder, not an automatic trade.
- If a player is fixed, redeploy them to help the next stuck teammate.
- Escalate host-only needs immediately instead of trying workarounds.
