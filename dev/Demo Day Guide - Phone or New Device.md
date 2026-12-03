# Demo Day Guide: Phone or New Device

Use this checklist to run Move-In Day without the development laptop. The frontend is on GitHub Pages; the live game server is Cloud Run. You need access to the Google account that owns project `shineon2` to start or stop the server and retrieve the host key.

## Before leaving your current device

- [ ] Confirm the GitHub Pages workflow completed successfully. Its Actions variables should be:
  - `VITE_SERVER_URL` = `https://move-in-day-164593808563.asia-south1.run.app`
  - `VITE_PUBLIC_URL` = `https://nagaditya39.github.io/last-ember-rpg`
- [ ] The **Open board** link fix is in `client/src/HostScreen.tsx`. Push it to GitHub and wait for the Pages workflow to succeed. Until then, open the direct board link below.
- [ ] Save the host key in a password manager or another private place, or make sure you can sign in to Google Cloud and retrieve it from Secret Manager. Never share the host key or the host-console link with players.
- [ ] Bookmark these public pages:
  - Players: <https://nagaditya39.github.io/last-ember-rpg/>
  - Host console: <https://nagaditya39.github.io/last-ember-rpg/#/host>
  - Board: <https://nagaditya39.github.io/last-ember-rpg/#/board>
- [ ] If you are not using the server until tomorrow, scale it to zero using the instructions at the end. This avoids keeping the manually scaled instance running overnight.

## Start the server tomorrow

On a phone or another computer, sign in to the Google account with access to project `shineon2`. Open Google Cloud Console and start **Cloud Shell**. On a phone, use the browser's desktop-site option if the Cloud Shell controls are difficult to use.

Run:

```bash
gcloud config set project shineon2
gcloud run services update move-in-day \
  --region=asia-south1 \
  --scaling=1
```

Wait for the command to finish, then check the service:

```bash
curl -i https://move-in-day-164593808563.asia-south1.run.app/api/status
```

Expect an HTTP `200` response. If Cloud Shell is inconvenient on the phone, open that status URL in the browser; it should show JSON.

If you did not save the host key beforehand, retrieve it in Cloud Shell:

```bash
gcloud secrets versions access latest \
  --secret=move-in-day-host-key \
  --project=shineon2
```

Treat the output as a password. Do not paste it into a group chat, screenshot, or shared document.

## Host the demo

1. Open the host console: <https://nagaditya39.github.io/last-ember-rpg/#/host>.
2. Enter the host key in the form and select **Open console**. Confirm that the console connects and is not showing **Reconnecting…**.
3. Open the board in another tab or on a projector: <https://nagaditya39.github.io/last-ember-rpg/#/board>. The host console also has an **Open board** button.
4. Have players scan the QR code shown on the host console, or send them the public player link: <https://nagaditya39.github.io/last-ember-rpg/>.
5. Wait until at least two players have joined. For a solo rehearsal, use two separate browsers or browser profiles (for example, Chrome and Edge, or a normal and private window) so each player has a separate saved identity.
6. Click **Start demo** for the practice round. Players find someone holding the badge they need and use the in-game swap code. The practice round does not count toward the game. It ends automatically; **Stop demo and return to lobby** ends it early.
7. When ready for the actual game, wait until sign-up is complete and click **Create teams**. This closes sign-up. Then click **Start the game**.

Keep the host console open and the phone awake; connect it to power if possible. Cloud Run limits each WebSocket connection to 60 minutes. The app reconnects, but if a player remains disconnected, have them reopen the player page and rejoin.

## Stop Cloud Run after the demo

In Cloud Shell, run:

```bash
gcloud run services update move-in-day \
  --region=asia-south1 \
  --scaling=0
```

This disables the manually scaled service so it no longer keeps a running instance. Its URL will not serve the game until you start it again with `--scaling=1`. The deployment and stored container image remain available for the next demo. Other Google Cloud resources or stored artifacts can still have charges, so check the project's Billing page; scaling this service to zero is not the same as deleting the project.

You can also change scaling in Google Cloud Console: **Cloud Run → move-in-day → Scaling**, set **Manual scaling** to `0`, and apply the change. To restart it, set the count back to `1`.
