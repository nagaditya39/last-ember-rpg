/**
 * Move-In Day server: one Node process, one Game for the whole event, Socket.IO for transport.
 *
 *   players   open /            join with a name (token kept in the browser so a reload keeps the seat)
 *   board     open /board       read-only leaderboard for the projector
 *   host      open /host?key=…  controls: demo, create teams, start, Master Keys, end
 *
 * Environment: PORT, HOST_KEY (random if unset, printed at start), PUBLIC_URL (what the QR code points to),
 * DEMO_SECONDS, PLAY_MINUTES, KEYS_AFTER_MINUTES, RELAX_AFTER_MINUTES, MIN_TEAM, MAX_TEAM.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import { Game } from '../shared/game';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '../dist');

const PORT = Number(process.env.PORT ?? 3000);
const HOST_KEY = process.env.HOST_KEY ?? crypto.randomBytes(4).toString('hex');
const PUBLIC_URL = (process.env.PUBLIC_URL ?? '').replace(/\/+$/, '');
// Origin (scheme + host, no path) of the static client when it is hosted elsewhere, e.g. https://user.github.io
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN ?? '').trim().replace(/\/+$/, '');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const num = (v: string | undefined, d: number) => (v !== undefined && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

const sockets = new Map<string, Socket>();
let io: Server;

const game = new Game(
  {
    world: (p) => io.to('world').emit('world', p),
    board: (p) => io.to('board').emit('board', p),
    me: (pid, p) => sockets.get(pid)?.emit('me', p),
    toast: (pid, t) => sockets.get(pid)?.emit('toast', t),
  },
  {
    demoSeconds: num(process.env.DEMO_SECONDS, 90),
    playSeconds: num(process.env.PLAY_MINUTES, 18) * 60,
    keysAfterSeconds: num(process.env.KEYS_AFTER_MINUTES, 12) * 60,
    relaxAfterSeconds: num(process.env.RELAX_AFTER_MINUTES, 10) * 60,
    minTeam: num(process.env.MIN_TEAM, 12),
    maxTeam: num(process.env.MAX_TEAM, 16),
  },
);

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/api/status') {
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    if (CLIENT_ORIGIN) res.setHeader('access-control-allow-origin', CLIENT_ORIGIN);
    res.end(JSON.stringify({ ok: true, publicUrl: PUBLIC_URL, ...game.stats() }));
    return;
  }
  // static client; any unknown path (/board, /host) falls back to the single page app
  let file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
  if (!fs.existsSync(file)) {
    res.statusCode = 200;
    res.setHeader('content-type', 'text/plain');
    res.end('Server is running. Build the client with `npm run build`, or run `npm run dev:client` and open http://localhost:5173');
    return;
  }
  res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

io = new Server(server, {
  pingInterval: 25000,
  pingTimeout: 30000,
  maxHttpBufferSize: 1e5,
  // Only the configured client origin may connect cross-origin. Unset = same origin only (local dev / npm start).
  ...(CLIENT_ORIGIN ? { cors: { origin: CLIENT_ORIGIN } } : {}),
});

const PLAYER_EVENTS = new Set(['post', 'unpost', 'start', 'enter', 'respond', 'cancel', 'claim', 'key', 'leave']);

function keyOk(given: unknown): boolean {
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(HOST_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

io.on('connection', (socket) => {
  let pid = '';
  let isHost = false;

  socket.on('join', (data: { name?: string; token?: string }) => {
    const token = String(data?.token ?? '').slice(0, 64);
    if (!token) return socket.emit('fatal', { message: 'Missing player token.' });
    const res = game.join(token, String(data?.name ?? ''));
    if (!res.ok) return socket.emit('fatal', { message: res.error });
    // the secret token stays on the server; everything else uses the public id
    const id = res.player.id;
    const old = sockets.get(id);
    if (old && old !== socket) old.disconnect(true);
    pid = id;
    sockets.set(pid, socket);
    socket.join('world');
    socket.emit('joined', { id: pid });
    socket.emit('world', game.world());
    const me = game.me(pid);
    if (me) socket.emit('me', me);
  });

  socket.on('board', () => {
    socket.join('board');
    socket.emit('board', game.board());
  });

  socket.on('host', (data: { key?: string }) => {
    if (!keyOk(data?.key)) return socket.emit('host-error', { message: 'Wrong host key.' });
    isHost = true;
    socket.join('world');
    socket.join('board');
    socket.emit('host-ok', {});
    socket.emit('world', game.world());
    socket.emit('board', game.board());
  });

  socket.onAny((ev: string, payload: unknown) => {
    if (isHost && ev.startsWith('h:')) {
      const r = game.hostAction(ev.slice(2), payload);
      socket.emit('host-result', { ev: ev.slice(2), ...r });
      game.flush();
      return;
    }
    if (pid && PLAYER_EVENTS.has(ev)) game.handle(pid, ev, payload);
  });

  socket.on('disconnect', () => {
    if (pid && sockets.get(pid) === socket) {
      sockets.delete(pid);
      game.setConnected(pid, false);
    }
  });
});

setInterval(() => game.tick(), 1000).unref();
setInterval(() => game.flush(), 250).unref();

server.listen(PORT, () => {
  const base = PUBLIC_URL || `http://localhost:${PORT}`;
  console.log(`Move-In Day is running on port ${PORT}`);
  console.log(`  Players: ${base}/`);
  if (CLIENT_ORIGIN) {
    // Static host cannot serve /board or /host, so use the hash routes.
    console.log(`  Board:   ${base}/#/board`);
    console.log(`  Host:    ${base}/?key=${HOST_KEY}#/host`);
  } else {
    console.log(`  Board:   ${base}/board`);
    console.log(`  Host:    ${base}/host?key=${HOST_KEY}`);
  }
});
