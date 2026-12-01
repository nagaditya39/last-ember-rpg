# Handover: Move-In Day

Dec 1, 2026. Everything someone needs to run, change or extend the game. For a visual tour see `Walkthrough - Move-In Day.md`. The previous *Project Bridgeline* documents are in `dev/archive/` for history only.

## Status

Built and working: lobby, demo round, dynamic teams, badge setup, swaps with codes, opt-in marketplace, strict-then-relaxed rule, Master Keys and the Spare shelf, finishing slots, Best Neighbour, live leaderboard route, host console, and a browser-only demo.

Verified:
- `npm run typecheck` is clean.
- `npm run test:engine` passes 142 checks.
- `npm run sim` passes for 24, 40, 60, 100, 140, 160, 170, 180 and 200 players, with and without Master Keys.
- A load test with 180 real WebSocket players plus a host ran a full game on a local server: 13 of 13 floors opened, no unexpected disconnects. Codes reached the starter in about 140 ms (p50) and the confirm prompt reached the second person in about 250 ms (p50). Those are localhost numbers and say nothing about a cloud host.
- The player, board and host screens were checked in headless Edge. A real two-browser run covered start swap, enter code, confirm and the finish screen.

Not verified: any real phone, the hotspot setup (the PC's firewall blocked it and no rule was added), any cloud deployment, and more than one event on one server.

## The game, in rules

- 10 badges (colour, shape and name). Everyone holds one badge and needs a different one. Team size 12 to 16, chosen so the average is closest to 14 (170 players make 12 teams of 14 or 15).
- A team opens its floor when every member holds the badge they need.
- **Swap codes.** Player A taps Start a swap and gets a 4 character code. Player B taps Enter a code, sees what they give and get, and confirms. One code per meeting. It works once, expires after 2 minutes unused and 45 seconds after entry if not confirmed. Five wrong codes in a row means a 30 second lockout.
- **Strict then relaxed.** For the first 10 minutes of play a swap works only if **both** people end up with the badge they need. Afterwards it works if **at least one** does. Fixed players never swap. The demo is always strict.
- **Opt-in marketplace.** A player says which badge they hold and which they need. The server rejects a listing that does not match their real badges. A listing disappears after a swap or when the player is done. The public player table carries only each player's held badge, never their need.
- **Master Keys.** Released at minute 12 (host-editable). Each team gets `ceil(unfixed / 3)` keys, at least 1 if anyone is unfixed. A teammate uses one on a stuck teammate. The fixed teammate's old badge goes to the Spare shelf. Anyone whose need matches a shelf badge can claim it, swapping their wrong badge onto the shelf.
- **Best Neighbour.** The team with the most cross-team help: swaps that left a player from another team with the badge they needed. Ties go to the team that reached the count first.
- **Ranking.** Finished floors by finishing slot, then the rest by percent fixed.

## Running an event

Before:
1. `npm install`, `npm run build`.
2. Start the server: `HOST_KEY=<secret> PUBLIC_URL=<address phones can reach> npm start` (PowerShell: `$env:HOST_KEY='...'; $env:PUBLIC_URL='...'; npm start`).
3. Open `/board` on the projector and `/host?key=<secret>` on the host laptop. Check the QR code opens the player page from a phone.
4. Phones must be able to reach the server. On Windows, set the network to Private and allow inbound TCP on the port in the firewall (needs admin).

During:
1. Players scan, join, wait. Optional **Start demo**, wait for it to end.
2. **Create teams**, give people a minute to find teammates, **Start the game**.
3. Watch `/board`. Use Relax swaps now, Release Master Keys now, and Mark absent when needed.
4. When the game ends, **New game** returns to the lobby.

Do not restart the server mid-event: all state is in memory.

## Configuration

Environment variables: `PORT` (3000), `HOST_KEY` (random if unset, printed at start), `PUBLIC_URL` (what the QR code points to), `DEMO_SECONDS` (90), `PLAY_MINUTES` (18), `RELAX_AFTER_MINUTES` (10), `KEYS_AFTER_MINUTES` (12), `MIN_TEAM` (12), `MAX_TEAM` (16).

The host console can override demo length, team size range, play minutes, strict-swap minutes and key timing per event. Engine defaults live in `shared/game.ts` (`GameOptions`).

## Architecture

```
shared/game.ts     Game: the whole event, no I/O. Lobby, demo, teams, swaps, codes, marketplace, keys, shelf, scoring, views
shared/setup.ts    planTeams (sizes) and makeSetup (badges), seeded and invariant-checked
shared/bots.ts     BotDriver: practice players using the public player actions
shared/badges.ts   the ten badges and team colours
shared/types.ts    wire types (World, Me, BoardView, rows)
server/index.ts    Node + Socket.IO, serves dist/, one Game per process
client/src/        PlayerApp, BoardScreen, HostScreen, net.ts (Socket.IO or in-browser demo), demo.ts
```

How it runs: the server holds one `Game`. A 1 second timer calls `tick()` (expiry, rule change, keys, end). A 250 ms timer calls `flush()`, which sends only what changed.

Views:
- **World** (shared, broadcast to players and host): phase, clock values, players (id, name, team, held badge, flags), teams, spare shelf, marketplace listings, rule state, a team-split preview.
- **Me** (private, sent to one player): their badges, listing, the code they started, and any confirm prompt.
- **Board** (shared, board room and host): ranked teams, stats, Best Neighbour, ticker.

Security model: each player has a public id and a separate secret token kept in their browser. The token never appears in any view (tested). Swap codes appear only in the starter's private view. Host actions need the host key and are accepted only from a socket that proved it.

### Socket events

Client to server (players): `join {name, token}`, `post {hold, need}`, `unpost`, `start`, `enter {code}`, `respond {id, accept}`, `cancel`, `claim {id}`, `key {target}`, `leave`.

Client to server (board and host): `board`, `host {key}`, and host actions `h:demo`, `h:teams`, `h:start`, `h:keys`, `h:relax`, `h:absent`, `h:reopen`, `h:end`.

Server to client: `joined`, `world`, `me`, `board`, `toast`, `fatal`, `host-ok`, `host-error`, `host-result`.

## Checks

| Command | What it covers |
| --- | --- |
| `npm run typecheck` | Server, shared engine and client |
| `npm run test:engine` | Team planning, badge setup, strict then relaxed swaps, code format, wrong-code lockout, expiry and one-use, marketplace validation, keys and shelf, slots, Best Neighbour, absent players, token and code privacy |
| `npm run sim` | Whole events from 24 to 200 players through the real code flow: team sizes, badge invariants, no team can finish alone, strict phase fixes players in pairs, everyone finishes with and without keys, no token leaks |
| `npm run loadtest` | 180 real sockets plus host. Needs `HOST_KEY` and `TARGET` |

## Why it is built this way

- **Codes in person.** The room is a single space, so a short code proves two people met and removes the need to find each other on screen. It also removes accidental taps on someone far away.
- **Opt-in marketplace.** An open table of everyone's badges made matching too easy. Saying what you hold and need is a small deliberate step.
- **Strict first.** It forces real hunting for a perfect match early. Relaxed later keeps the game from stalling.
- **Relaxed alone was too easy to finish; strict alone gets stuck.** In a rough simulation with random matching, a strict rule left about a third of players stuck at the end. The relaxed rule left none. Hence strict for a while, then relaxed.
- **Master Keys and the Spare shelf** rescue the last few players if some are still stuck.
- **One server, in-memory state.** An event is 30 minutes. A simpler single process beats a database for this. The cost is that a restart ends the event.

## Known limits

- The strict phase leaves people waiting. With instant, perfect practice players about 60% are fixed before minute 10 and the rest wait for the relaxed rule. Real players are slower. Tune `RELAX_AFTER_MINUTES`, or use Relax swaps now.
- Master Keys default to minute 12, after the relaxed rule starts, so they mostly help the last few players.
- State is in memory. No pause button. One event per server process.
- People who join after teams are created can only watch.
- The load test and timings are from localhost only.
- The browser demo cannot show the "enter a code" side of a swap.
- Accessibility: badges carry a name and shape as well as a colour. Full accessibility validation needs manual testing with assistive tools.

## Ideas for later

- A pause and resume button.
- Saving state so a restart does not end an event.
- Suggesting three-way swaps to players who are stuck in a chain.
- A practice mode where the second person's side can be tried alone.
- A timed relaxed rule per team instead of for everyone.

## Hosting notes

- GitHub Pages can only host the browser demo, not the real game. `.github/workflows/pages.yml` deploys the demo on every push to `main`.
- The real game needs a Node host with WebSocket support and exactly one running instance. Options discussed: Lightsail or EC2 with a fixed IP, or a managed service such as Render or Railway. `tsx` is currently a dev dependency, so install dev dependencies on the server or move it to dependencies.
- Hotspot testing needs the PC's network profile set to Private and an inbound firewall rule for the port. If the phone providing the hotspot is an iPhone, it may not be able to open pages on its own hotspot clients, so test from a second device.
