# Hosting Move-In Day: GitHub Pages frontend + cloud backend

This guide describes a $0-trial deployment for one event lasting up to 12 hours. It is a plan, not a deployment that has already been tested.

**Recommended first attempt: Google Cloud Run + GitHub Pages.** It avoids managing a VM, DNS and TLS. The VM paths later in this guide remain alternatives if you prefer a traditional server.

## Architecture

- GitHub Pages serves the built React app: players, board and host console.
- The recommended backend is one Google Cloud Run service; a single AWS EC2 or Google Compute Engine VM is an alternative.
- Cloud Run provides the HTTPS endpoint. For a VM, a free DNS hostname and Caddy provide HTTPS and proxy requests to the Node process.
- The browser connects to the backend using Socket.IO over HTTPS/WSS. Game state remains in one Node process.

This removes the laptop as the game server. It does not remove the need for reliable venue Wi-Fi or internet access: 150 devices on one phone hotspot can still overload that network.

Do not run multiple backend instances. The game state is in memory, and instances do not share it. A backend process restart ends the current event.

## Implementation status

The split-hosting code changes are implemented in this repository:

- The Pages workflow builds the real app and uses `/last-ember-rpg/` as its base path: [`.github/workflows/pages.yml`](../.github/workflows/pages.yml).
- The browser can connect to a separately configured Socket.IO backend with `VITE_SERVER_URL`; if unset, it retains same-origin behavior for local development: [`client/src/net.ts`](../client/src/net.ts).
- The Socket.IO server allows configured browser origins using `CLIENT_ORIGIN`. Its default is `http://localhost:5173` for local development: [`server/index.ts`](../server/index.ts).
- The board QR code prefers `VITE_PUBLIC_URL`, so Pages does not incorrectly fetch `/api/status` from its own static origin: [`client/src/QR.tsx`](../client/src/QR.tsx).
- `tsx` is a production dependency; [`Dockerfile`](../Dockerfile) packages the Node backend without the frontend, and [`.dockerignore`](../.dockerignore) keeps build inputs small.
- The app supports Pages hash routes: `#/board` and `#/host`.

## Recommended option: Google Cloud Run

Cloud Run is a better first cloud-hosting trial for this project than a VM: it provides an HTTPS endpoint and supports WebSockets without you managing the operating system or a TLS proxy. New Google Cloud customers currently receive $300 in trial credits for 90 days; a payment method is required for verification. The trial does not bill you, and resources stop if you do not upgrade when it ends.

The Cloud Run free tier is usage-based, not an unconditional free server. With instance-based billing, the current monthly free allocation is 240,000 vCPU-seconds and 450,000 GiB-seconds. A single 1-vCPU, 1-GiB instance running for 12 hours uses 43,200 of each, before other usage. Network egress and usage elsewhere in the billing account are separate, so check the [current pricing](https://cloud.google.com/run/pricing). A trial account avoids charges during its trial period unless you upgrade.

### Cloud Run constraints for this game

- Cloud Run treats an open WebSocket as an active request and uses instance-based billing. It will not scale that instance to zero while the player connections remain open.
- Each WebSocket request has a maximum timeout of 60 minutes. The app uses Socket.IO reconnection and rejoins with the player's saved token, but test a forced reconnect. The scheduled game is 30 minutes, so the limit should not interrupt one event if players do not connect more than an hour beforehand.
- The game exists only in one Node process's memory. Use **manual scaling to exactly 1 instance** and concurrency of at least **200** for 150 players plus the host and board. A maximum-instance autoscaling cap can be exceeded briefly during traffic spikes; multiple instances would have separate, inconsistent games. A process restart still loses the game.
- Route 100% of service traffic to one revision. Avoid traffic splits and tagged test revisions during the event.
- Google documents up to 1,000 concurrent requests per container. Set the service's concurrency explicitly; do not rely on a default of 80.
- Manual scaling keeps one instance running and billed even while idle. Start it only for the event window, and wait for it to become healthy before participants arrive. Automatic scaling can scale to zero when idle, but is not the recommended setting for this in-memory game.

### Cloud Run setup outline

1. Use the already implemented app and workflow in **Code changes now in the repository**. From the repository root, confirm `Dockerfile` is present and `npm run typecheck` passes.
2. Create a Google Cloud project, enable billing for the trial account, install the Google Cloud CLI, then authenticate and select your project:

   ```powershell
   gcloud auth login
   gcloud config set project YOUR_PROJECT_ID
   ```

3. In Google Cloud **Secret Manager**, create a secret named `move-in-day-host-key` with a long random alphanumeric value. For example, generate 64 hexadecimal characters in PowerShell with:

   ```powershell
   [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
   ```

   Copy the result directly into Secret Manager. Do not put it in the repository or GitHub Actions. Grant the Cloud Run service identity permission to access this secret (`Secret Manager Secret Accessor`) if prompted.
4. Deploy the backend from the repository root. Replace `REGION` with a region near the venue:

   ```powershell
   gcloud run deploy move-in-day `
     --source . `
     --region REGION `
     --allow-unauthenticated `
     --concurrency 200 `
     --timeout 3600 `
     --cpu 1 `
     --memory 1Gi `
     --scaling 1 `
     --set-env-vars "CLIENT_ORIGIN=https://nagaditya39.github.io,PUBLIC_URL=https://nagaditya39.github.io/last-ember-rpg" `
     --set-secrets "HOST_KEY=move-in-day-host-key:latest"
   ```

   The command builds from the checked-in [`Dockerfile`](../Dockerfile). `--allow-unauthenticated` is required for players; host controls still require `HOST_KEY`. If secret access is denied, grant the Cloud Run runtime service account access to the named secret and redeploy.
5. Copy the HTTPS service URL printed by the deploy command. Check `https://YOUR_CLOUD_RUN_URL/api/status`. It should return JSON including the Pages `publicUrl`.
6. In repository **Settings > Secrets and variables > Actions > Variables**, set:
   - `VITE_SERVER_URL` = the Cloud Run URL, e.g. `https://move-in-day-xxxxx-uc.a.run.app`, with no trailing slash.
   - `VITE_PUBLIC_URL` = `https://nagaditya39.github.io/last-ember-rpg`, with no trailing slash.

   The Pages workflow fails clearly until both values exist. Then run it from **Actions > Deploy app to GitHub Pages > Run workflow**, or push a commit to `main`.
7. Check Cloud Run is manually scaled to exactly one instance, concurrency is at least 200, timeout is 3,600 seconds, and all traffic goes to one revision. Do not deploy another revision or change scaling during the event.
8. Test the deployed service with the load test below. Confirm all clients join the same game, verify the Pages player/board/host flows on a phone, force a reconnect, and check billing/egress. The load test mutates game state; scale the service to zero and back to one (or redeploy) afterward to reset it before a real event.

Use the Cloud Run-provided HTTPS URL; no custom domain, DNS or Caddy setup is required. Cloud Run's [WebSocket guidance](https://cloud.google.com/run/docs/triggering/websockets) covers request timeouts and reconnect behavior.

Cloud Run's request-based free allowance is not the relevant calculation for long-lived WebSockets: Google says an instance with an open WebSocket is billed using instance-based billing. See [Cloud Run pricing](https://cloud.google.com/run/pricing). Because this still requires a billing account and usage beyond free quotas can be charged, do not upgrade a trial account if you cannot accept charges.

## Why not Cloudflare Workers for the first deployment?

Cloudflare Workers' 100,000-request daily limit does not mean the existing Node server can be deployed there unchanged. This app uses `node:http` and Socket.IO; Workers use a different request/WebSocket runtime. A shared game would need a Durable Object to coordinate players, plus a replacement or adaptation of the Socket.IO transport.

Durable Objects support WebSockets, but their hibernation feature clears ordinary in-memory state while clients remain connected. The game state would need to be persisted and restored, or the object would need to remain active. That is a larger architectural change than the Cloud Run deployment. See Cloudflare's [WebSocket guide](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) and [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## Code changes now in the repository

| File | Change |
| --- | --- |
| [`client/src/net.ts`](../client/src/net.ts) | Pass `import.meta.env.VITE_SERVER_URL` to `io()`. Preserve the same-origin fallback when it is unset, so the Vite proxy still works locally. |
| [`client/src/env.d.ts`](../client/src/env.d.ts) | Declare the Vite environment variables used by the client, including `VITE_SERVER_URL` and `VITE_PUBLIC_URL`. |
| [`server/index.ts`](../server/index.ts) | Configure Socket.IO CORS for the exact `CLIENT_ORIGIN` (the Pages origin, without a path). Keep local development working when it is unset. Set `PUBLIC_URL` to the Pages root for status/QR information and print hash-route links for the board and host. Keep `HOST_KEY` server-side. |
| [`client/src/QR.tsx`](../client/src/QR.tsx) | Prefer `VITE_PUBLIC_URL` for the player QR URL. The current relative `/api/status` request goes to GitHub Pages in a split deployment, not to the game server. Keep the current URL fallback for local development. |
| [`vite.config.ts`](../vite.config.ts) | Build the real client with the Pages base path `/last-ember-rpg/`; use `/` for a custom domain at the site root. The app already recognizes `#/board` and `#/host`, so no path-rewrite server is needed. |
| [`package.json`](../package.json) and `package-lock.json` | `tsx` is a production dependency because the server's start command uses it at runtime. |
| [`Dockerfile`](../Dockerfile), [`.dockerignore`](../.dockerignore) | Backend-only Cloud Run image; Pages serves the frontend separately. |
| [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) | Keeps typecheck and engine checks, requires both GitHub Actions variables, builds the real frontend and uploads `dist` instead of `dist-demo`. |

The checked-in backend-only container is:

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY shared ./shared
COPY server ./server
USER node
CMD ["npm", "start"]
```

The `.dockerignore` excludes:

```text
.git
node_modules
dist
dist-demo
docs
```

The image intentionally omits the client; the Node server's `/api/status` and Socket.IO endpoints work without a built `dist/`.

In the Pages workflow, set the build environment and publish the real client:

```yaml
env:
  VITE_SERVER_URL: ${{ vars.VITE_SERVER_URL }}
  VITE_PUBLIC_URL: ${{ vars.VITE_PUBLIC_URL }}
```

Then replace `npm run build:demo` with:

```yaml
- run: npm run build -- --base=/last-ember-rpg/
- uses: actions/upload-pages-artifact@v3
  with:
    path: dist
```

The board URL is `https://nagaditya39.github.io/last-ember-rpg/#/board`. The host URL is `https://nagaditya39.github.io/last-ember-rpg/?key=HOST_KEY#/host`; the query must precede the hash so the existing host screen can read the key.

The backend hostname and frontend origin are different settings:

| Setting | Where it goes | Example | Secret? |
| --- | --- | --- | --- |
| `VITE_SERVER_URL` | GitHub Actions repository variable; baked into the client build | `https://mid-game.duckdns.org` | No |
| `VITE_PUBLIC_URL` | GitHub Actions repository variable; baked into the client build | `https://nagaditya39.github.io/last-ember-rpg` | No |
| `CLIENT_ORIGIN` | Backend environment | `https://nagaditya39.github.io` | No |
| `PUBLIC_URL` | Backend environment; Pages root used by the server's status response and printed links | `https://nagaditya39.github.io/last-ember-rpg` | No |
| `HOST_KEY` | Backend environment only | A long random value | **Yes** |
| `PORT` | Backend environment; Cloud Run provides it, while the app defaults to `3000` on a VM | Set by Cloud Run | No |

Never put `HOST_KEY` in GitHub Actions variables, the frontend build, or the repository. The host link necessarily includes the key, so share it only with the host.

## Choose a cloud account

If you prefer a traditional VM over Cloud Run, use the provider's trial/free-account plan and one VM in a region near the venue. Trial eligibility, credits and available machine types depend on the account; confirm the console labels the resources as covered before creating them.

### Google Cloud

New Google Cloud customers currently receive $300 in trial credits for 90 days. The trial requires a payment method for verification. Google says the trial does not bill you; if you do not upgrade, the trial ends and its resources are stopped.

1. Start the [Google Cloud Free Trial](https://cloud.google.com/free).
2. Create one Ubuntu LTS VM in a region near the event using [Compute Engine](https://cloud.google.com/compute/docs/instances/create-start-instance).
3. Select a modest machine covered by the trial credits. Do not assume the smallest free-tier shape will handle 150 clients; verify it with the load test below.
4. Give the VM an external IPv4 address. Use a free DNS hostname and point its A record at that address.
5. In the VPC firewall, allow TCP 80 and 443 from the internet. Allow TCP 22 only from your own current IP address.

### AWS

The AWS Free account plan currently provides $100 in credits initially, with up to $100 more available through eligible activities, for up to six months. AWS says the Free account plan does not incur charges unless you upgrade; the account closes when the period ends or credits are exhausted.

1. Create an [AWS Free Tier account](https://aws.amazon.com/free/) and select the **Free account plan**, not the Paid account plan.
2. Launch one Ubuntu EC2 instance in a region near the event. Confirm the selected instance and associated resources are covered by the Free account plan or its credits. Follow the [EC2 launch guide](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/EC2_GetStarted.html).
3. Create and safely keep an SSH key pair.
4. In the security group, allow TCP 80 and 443 from the internet. Allow TCP 22 only from your own current IP address; never expose SSH to `0.0.0.0/0`.
5. Use the VM's public IPv4 address with a free DNS hostname. Avoid adding paid services such as a load balancer, NAT gateway or managed database.

## VM option: configure DNS, HTTPS and the server

1. Register a free hostname with a dynamic DNS provider such as [DuckDNS](https://www.duckdns.org/), or use a domain you already own. Point its A record at the VM's public IPv4 address. If that address changes, update the DNS record.
2. Install Node.js 20, Git and Caddy on the VM. Caddy can issue and renew HTTPS certificates automatically when the DNS record points to the VM and ports 80/443 are reachable. See [Caddy automatic HTTPS requirements](https://caddyserver.com/docs/automatic-https).
3. Clone the repository and install dependencies:

   ```sh
   git clone https://github.com/nagaditya39/last-ember-rpg.git
   cd last-ember-rpg
   npm ci
   npm run build
   ```

   `tsx` is now in production dependencies, so `npm ci --omit=dev` can install the server runtime dependencies if you choose to run directly on a VM instead of using the Dockerfile.
4. Create a root-only environment file for the server with `PORT`, `HOST_KEY`, `CLIENT_ORIGIN` and `PUBLIC_URL`. Set `PUBLIC_URL` to the Pages root, without a trailing slash. Keep the file out of Git and restrict its permissions. Set `HOST_KEY` to a long random value.
5. Configure Caddy to proxy the DNS hostname to `127.0.0.1:3000`, for example:

   ```caddy
   mid-game.duckdns.org {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   Replace the example hostname with yours. Caddy handles HTTPS and forwards Socket.IO WebSocket traffic.
6. Run `npm start` under a `systemd` service so the Node process starts on boot and restarts if it crashes. Use the absolute `npm` path on the VM and load secrets from the protected environment file.
7. Keep port 3000 private to the VM. Public access should go through Caddy on ports 80/443. Keep SSH restricted to your IP.
8. Verify `https://YOUR_HOSTNAME/api/status` returns the game status before building the Pages client with that hostname.

## Configure GitHub Pages

1. In the repository's **Settings > Secrets and variables > Actions > Variables**, add `VITE_SERVER_URL` and `VITE_PUBLIC_URL`. These are public values used in the client build, not credentials. The workflow intentionally fails before deploying if either is missing.
2. Confirm Pages is enabled for the repository and uses **GitHub Actions** as its publishing source.
3. After the Cloud Run service is deployed and its URL is set as `VITE_SERVER_URL`, push to `main` or run the Pages workflow manually; it builds the real frontend with the variables and publishes `dist`.
4. Test the player URL, board hash route, host hash route and QR code. Confirm the browser connects to the HTTPS backend and does not report a CORS, mixed-content or certificate error.

The project server's `PUBLIC_URL` is currently used for printed links and `/api/status`. In this architecture, those links must point to the Pages frontend, not the VM hostname. Keep that separate from `VITE_SERVER_URL`, which points to the VM.

## Test before the event

1. Test one phone on the same type of venue Wi-Fi participants will use. Verify join, board updates, host actions and a full swap.
2. Run the existing 150-player load test against a separate test deployment or before the event, not while the real game is running:

   ```powershell
   $env:TARGET = 'https://YOUR_HOSTNAME'
   $env:HOST_KEY = 'YOUR_TEST_HOST_KEY'
   $env:PLAYERS = '150'
   npm run loadtest
   ```

   The test joins players and starts a game, so it changes the server's in-memory state. Restart the service and verify it is back in the lobby after the test. Local load-test results are not a substitute for this cloud test.
3. Check CPU, memory, disconnects and cloud outbound-traffic usage during the test. If the VM struggles, resize it within the trial credits and repeat.
4. Rehearse the full host flow and test the Pages URL from a phone using cellular data as well as venue Wi-Fi.
5. On event day, start the VM and verify the backend status, board and host pages before sharing the QR code. Do not restart or redeploy the backend during the game.

## Stop costs after the event

For Cloud Run, set manual scaling to `0` or delete the service after the event; manual scaling to `1` keeps an instance allocated and billed while idle. Delete the service's Artifact Registry image if you no longer need it. For a VM, stop or delete it; for the strongest cleanup, delete the VM and its boot disk, plus any reserved IP or other resources you created. Stopping a VM may leave disks or reserved addresses billable on some plans. Do not upgrade a free/trial account unless you explicitly accept paid usage.

## Reliability limits

- Trial credits are temporary, and free VMs do not provide an event-availability guarantee.
- One VM is a single point of failure. A VM restart ends the current game because the game state is in memory.
- Pages and the VM both depend on internet access. The venue's Wi-Fi/access points can still be the bottleneck for 150 devices.
- A cloud load test is required; the repository's existing successful 180-player test was run locally.

