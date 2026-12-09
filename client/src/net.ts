import { io } from 'socket.io-client';
import { attachDemo } from './demo';

export const IS_DEMO = typeof __DEMO__ !== 'undefined' && __DEMO__;

export type Role = 'player' | 'board' | 'host';

export interface NetInit {
  role: Role;
  /** player: display name */
  name?: string;
  /** player: secret per-browser token (never shown to anyone) */
  token?: string;
  /** host: the host key */
  key?: string;
}

export interface Net {
  emit(ev: string, payload?: unknown): void;
  on(ev: string, fn: (p: any) => void): void;
  close(): void;
}

/** Real mode: a Socket.IO connection. It re-introduces itself after any reconnect, so a lost signal keeps the seat. */
function realNet(init: NetInit): Net {
  // Split deployment (static client on GitHub Pages, game server elsewhere): connect to VITE_SERVER_URL.
  // Unset keeps the same-origin behaviour used by `npm start` and the Vite dev proxy.
  const serverUrl = (import.meta.env.VITE_SERVER_URL ?? '').trim().replace(/\/+$/, '');
  const opts = { transports: ['websocket', 'polling'] };
  const socket = serverUrl ? io(serverUrl, opts) : io(opts);
  socket.on('connect', () => {
    if (init.role === 'player') socket.emit('join', { name: init.name, token: init.token });
    else if (init.role === 'board') socket.emit('board');
    else socket.emit('host', { key: init.key });
  });
  return {
    emit: (ev, p) => socket.emit(ev, p),
    on: (ev, fn) => {
      socket.on(ev, fn);
    },
    close: () => socket.close(),
  };
}

export function createNet(init: NetInit): Net {
  return IS_DEMO ? attachDemo(init) : realNet(init);
}
