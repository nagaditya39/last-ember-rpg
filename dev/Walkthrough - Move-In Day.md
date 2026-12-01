# Walkthrough: Move-In Day

Dec 1, 2026. A quick tour of what the game looks like and how an event runs. The screenshots were taken from the real build: player, board and host views from the browser demo, and the second-person confirm and finish screens from a real server with two browsers acting as two players.

## The idea in one minute

The company is moving into a new campus on Monday and the access badges got mixed up. **Everyone holds the wrong badge.** Each person needs one specific badge, and different people on the same team need different ones. People find each other in the room, swap badges with a short code, and help other teams. A team opens its floor when every member holds the right badge.

- 160 to 180 people, teams of 12 to 16, one room, phones only.
- About 30 minutes including explaining, a 90 second practice round and a short wrap-up.
- Swaps are **strict** for the first 10 minutes (both people must get their badge), then **relaxed** (one of them is enough).

## 1. Joining

| | |
| --- | --- |
| ![Welcome screen](../walkthrough/img/01-welcome.png) | ![Waiting room](../walkthrough/img/10-waiting-room.png) |
| Players scan the QR code on the big screen and type a name. | They wait in the waiting room. The host sees the head count grow. |

After the optional **Demo** round (90 seconds, 3 colours, no teams, nothing counts), the host taps **Create teams**.

| | |
| --- | --- |
| ![Teams ready](../walkthrough/img/11-ready.png) | |
| Every phone shows its floor and teammates, so people can find each other. Swapping is locked until the host starts the game. | |

## 2. Playing: the three tabs

| | |
| --- | --- |
| ![Me tab](../walkthrough/img/02-me.png) | ![Team tab](../walkthrough/img/03-team.png) |
| **Me**: the badge you hold and the one you need. A banner shows which swap rule is on and a countdown to the relaxed rule. | **Team**: every teammate and the badge they hold right now, with a tick on fixed ones. Master Keys appear here later. |

### The marketplace is opt-in

| | |
| --- | --- |
| ![Marketplace prompt](../walkthrough/img/04-marketplace-prompt.png) | ![Market table](../walkthrough/img/05-market.png) |
| Tap **Enter the marketplace** and say which badge you hold and which you need. The server checks it against your real badges. | The table lists people who did the same: name, team, badge held and badge needed. Filter by badge colour or search a name. Perfect matches float to the top. |

## 3. Swapping with a code

You meet someone who holds your badge and needs yours. One of you starts the swap, the other enters the code.

| | |
| --- | --- |
| ![Code shown](../walkthrough/img/06-swap-code.png) | ![Enter a code](../walkthrough/img/07-enter-code.png) |
| Person A taps **Start a swap** and reads the 4 character code out loud. | Person B taps **Enter a code** and types it. |
| ![Typing the code](../walkthrough/img/12-b-typing-code.png) | ![Confirm swap](../walkthrough/img/13-b-confirm.png) |
| Codes are upper case letters and digits, with no 0, O, 1 or I. | B sees what they give and get, and who it fixes, then taps **Confirm swap**. |
| ![A waiting](../walkthrough/img/14-a-waiting-for-confirm.png) | ![Floor open](../walkthrough/img/15-ended.png) |
| A sees that B entered the code and waits for the confirmation. | When the last member of a team is fixed, the floor opens and every member's phone shows the finishing place. |

Code rules: a code works once, expires after 2 minutes if nobody uses it, and expires 45 seconds after it is entered if the second person does not confirm. Five wrong codes in a row means a 30 second wait.

## 4. The big screen

![Live leaderboard](../walkthrough/img/08-board.png)

Open `/board` on the projector. Before the game it shows the QR code and the head count. During the game it shows:

- floors open and badges fixed overall,
- the **Best Neighbour** right now (the team that has helped other teams most),
- a row per team with progress, helps, and its finishing slot once open,
- the current swap rule with a countdown to the relaxed rule,
- a ticker of live events.

Finished floors lock into their finishing slot (#1, #2, ...). The rest are ranked by percent fixed.

## 5. The host console

![Host console](../walkthrough/img/09-host.png)

Open `/host?key=...` on a laptop. The host runs the event in this order:

1. **Start demo** (optional), then wait for it to end.
2. **Create teams**. Sign-up closes here. Later arrivals can only watch.
3. **Start the game**. Settings for play minutes, strict-swap minutes and Master Key timing are right next to it.
4. During play: **Relax swaps now**, **Release Master Keys now**, **Mark absent** for anyone who left, **End game**.
5. **New game** returns everyone to the lobby.

## What is real and what is demo

| | Real server | Browser demo (GitHub Pages) |
| --- | --- | --- |
| Players | Everyone's own phone | You, plus 59 practice colleagues |
| Swap codes | Both people use their own phone | You start a swap and a colleague with a matching badge enters your code. Entering a code yourself is not possible |
| Relaxed rule | After 10 minutes | After 2 minutes, so you can see both rules |
| `/board` and `/host` | Separate routes | `#/board` and `#/host` inside the same page |

## Not covered by these screenshots

Master Keys and the Spare shelf, the Team tab after keys are released, the Best Neighbour award at the end, and the host marking someone absent are tested by the rule tests and the simulator but were not captured here.
