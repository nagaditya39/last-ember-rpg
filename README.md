# Move-In Day

A 30 minute, single-room phone game for 160 to 180 people, played in teams of 12 to 16.

The company is moving into a new campus on Monday and the access badges got mixed up. **Everyone holds the wrong badge.** Each person needs one specific badge, and different people on the same team need different ones. Players swap and help each other, inside their team and across teams. A team opens its floor when every member holds the badge they need.

## How an event runs

| Time | What happens |
| --- | --- |
| 0:00 to 0:03 | Host explains the story and rules. The projector shows `/board` with a QR code |
| 0:03 to 0:06 | Players scan the QR code, type a name, and wait in the waiting room. The host sees a live head count |
| about 0:06 | **Demo**: the host taps Start demo. 90 seconds, 3 badge colours, no teams, nothing counts. It teaches the marketplace and the swap code |
| about 0:08 | Host taps **Create teams**. Every phone shows its floor and teammates |
| about 0:09 | Host taps **Start the game**. Phones show three tabs: Me, Team, Market |
| 0:09 to 0:27 | Play. `/board` shows the live leaderboard. Swaps are **strict** for the first 10 minutes and **relaxed** after. Master Keys are released at minute 12 of play |
| 0:27 to 0:30 | Final standings and the Best Neighbour award |

## The rules

- There are 10 badges. Each has a colour, a shape and a name, so it works for colour-blind players.
- Everyone holds one badge and needs a different one.
- **Strict swaps first, relaxed after 10 minutes.** For the first 10 minutes of play a swap works only if **both** people end up with the badge they need. After that it is enough if **at least one** of them does. Fixed players never swap, so nobody is pushed backwards. The host can change the 10 minutes, or relax early with one button.
- **The Market is opt-in.** Tap **Enter the marketplace** and say which badge you hold and which you need. The server checks it matches your real badge. Only people who did this appear in the table, with name, team, badge held and badge needed. You can filter by badge colour. A listing disappears after you swap or when you are done.
- **Swaps use a code, in person.** When you meet someone, one of you taps **Start a swap** and gets a 4 character code. Read it out. The other person taps **Enter a code** and types it, sees what they give and get, and taps **Confirm swap**. The code never changes and works once. It expires after 2 minutes unused, or 45 seconds after it is entered if nobody confirms. After 5 wrong codes in a row a player waits 30 seconds.
- **Master Keys**: partway through the game (default minute 12) each team still working gets `ceil(unfixed / 3)` keys, at least 1. Any teammate can use one on a stuck teammate from the Team tab. The fixed teammate's old badge goes to the **Spare shelf** in the Market, where anyone who needs it can claim it.
- **Best Neighbour**: the team with the most cross-team help, meaning swaps that left a player from another team with the badge they needed. Ties go to the team that got there first.
- Teams are ranked by percent fixed, and finished floors lock into their finishing slot.

## The screens

| Route | For | What it shows |
| --- | --- | --- |
| `/` | Players | Join, waiting room, then three tabs. **Me**: the badge you hold and the one you need. **Team**: every teammate and the badge they hold now. **Market**: a live table of everyone not done, with name, team, badge held and badge needed. Filter by badge colour or search a name |
| `/board` | Projector | QR code and head count before the game. Live leaderboard with progress, finishing slots, the Best Neighbour tag and a ticker during play |
| `/host?key=...` | Host | Demo, create teams, start, release Master Keys, mark someone absent, end, new game |

When a player's badge is right, their phone says **You're done**. When a team finishes, the board marks it Complete in its slot and every member's phone shows "Floor open, finished #N".

## Run it

```bash
npm install
npm run build          # builds the client into dist/
HOST_KEY=choose-a-key PUBLIC_URL=https://your-host.example npm start
```

PowerShell: `$env:HOST_KEY='choose-a-key'; npm start`

The server prints three links: players, board and host (with the key). Set `PUBLIC_URL` to the address phones can reach, so the QR code points to the right place. If `HOST_KEY` is not set, a random one is generated and printed.

Optional environment variables: `PORT` (3000), `DEMO_SECONDS` (90), `PLAY_MINUTES` (18), `RELAX_AFTER_MINUTES` (10), `KEYS_AFTER_MINUTES` (12), `MIN_TEAM` (12), `MAX_TEAM` (16). The host console can also override the demo length, team size range, play minutes, strict-swap minutes and key timing for each event.

Development with hot reload: `npm run dev:server` in one terminal, `npm run dev:client` in another, then open http://localhost:5173. To test several players on one computer, open `/?seat=1`, `/?seat=2` and so on in separate tabs.

## GitHub Pages and browser demo

`.github/workflows/pages.yml` builds and deploys the real multiplayer client to GitHub Pages on every push to `main`. Configure the Actions repository variables `VITE_SERVER_URL` (the HTTPS URL of the Socket.IO server) and `VITE_PUBLIC_URL` (the Pages site root) before deploying; the workflow fails clearly if either is missing. The Pages client needs a separately running Node server; Pages alone only hosts static files. Open the board with `#/board` and the host with `?key=...#/host`.

The browser-only practice demo remains available locally: `npm run build:demo` writes `dist-demo/index.html`, a self-contained page with 59 practice colleagues. Use `#/board` and `#/host` on that page. `npm run demo:docs` copies it to `docs/index.html`.

## Checks

| Command | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript across server, shared engine and client |
| `npm run test:engine` | Rule tests: team planning, badge setup, swap rule, stale and expired requests, Master Keys and the Spare shelf, finishing slots, Best Neighbour, absent players, token privacy |
| `npm run sim` | Plays whole events from 24 to 200 players. Checks team sizes (12 to 16), badge invariants, that no team can finish with teammates alone, that every player ends fixed with and without Master Keys, and that no public view leaks a secret token |
| `HOST_KEY=... TARGET=http://localhost:3000 PLAYERS=180 npm run loadtest` | Opens 180 real WebSocket players plus a host, runs a full game and reports request latency and message size. Point `TARGET` at your deployed URL to measure the real host |

## Layout

```
shared/game.ts     the whole event engine: lobby, demo, teams, swaps, Master Keys, Spare shelf, scoring, views
shared/setup.ts    team sizing and badge setup (pure, seeded, invariant-checked)
shared/bots.ts     practice players, used by the simulator and the browser demo
shared/badges.ts   the ten badges and team colours
shared/types.ts    wire types
server/index.ts    Node + Socket.IO server; serves dist/
server/*.ts        engine tests, simulator, load test
client/src         React UI: PlayerApp, BoardScreen, HostScreen, net.ts (Socket.IO or in-browser demo)
```

## How the setup works

- **Teams**: the number of teams is the one whose average size is closest to 14 inside the 12 to 16 range. 170 players make 12 teams of 14 or 15. Sizes differ by at most 1. If the count cannot fit the range, the host sees a warning.
- **Badges**: needs are spread so every badge is needed by about N/10 people, and each team gets a mix. About 40% of a team can be fixed by a teammate, and the rest hold badges that start on other teams. A team's holds never equal its needs, so no team can finish alone.
- **Privacy**: players have a public id and a separate secret token kept in their browser. The token never appears in any view. Host actions need the host key.

## More documentation

- [dev/Walkthrough - Move-In Day.md](dev/Walkthrough%20-%20Move-In%20Day.md): a screenshot tour of the player, board and host screens and how an event runs.
- [dev/Handover - Move-In Day.md](dev/Handover%20-%20Move-In%20Day.md): rules, architecture, socket events, configuration, test results, design reasons, known limits and hosting notes.
- dev/archive/: documents for the previous *Project Bridgeline* prototype. Not current.

## Known limits

- Game state lives in server memory, so a restart ends the event. Do not restart the server during play.
- There is one event per server process.
- Anyone who joins after teams are created can only watch. The host can start a new game from the lobby.
- The Pause button from the early design is not built. The host can end the game or let the timer run.
- The old *Project Bridgeline* story prototype was replaced. Its planning notes and screenshots are kept in `dev/archive/` for history only.
- Load numbers from localhost say nothing about a free cloud host. Run the load test against the deployed URL.
- The strict phase leaves some people waiting. In the simulator (instant, perfect players) about 60% are fixed before minute 10 and the rest wait for the relaxed rule. Real players are slower, so expect fewer. If it feels like too much waiting, lower `RELAX_AFTER_MINUTES` or tap **Relax swaps now** in the host console.
- Master Keys default to minute 12, which is after the relaxed rule starts. Most stuck players are freed by the relaxed rule first, so keys mostly help the last few. Adjust both timings on the host console if you want keys to matter more.
