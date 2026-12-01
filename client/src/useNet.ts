import { useEffect, useRef, useState } from 'react';
import { createNet, type Net, type NetInit } from './net';
import type { BoardView, Me, Toast, World } from '../../shared/types';

export interface NetState {
  net: Net | null;
  world: World | null;
  board: BoardView | null;
  me: Me | null;
  online: boolean;
  /** a fatal error from the server (full event, bad token). The connection is closed. */
  fatal: string;
  /** host only: true once the key was accepted */
  hostOk: boolean;
  hostError: string;
  /** host only: result of the last host action */
  hostResult: { ev: string; ok: boolean; error?: string } | null;
  toasts: (Toast & { id: number })[];
  /** milliseconds to add to Date.now() to get server time */
  offset: number;
}

const EMPTY: NetState = {
  net: null,
  world: null,
  board: null,
  me: null,
  online: true,
  fatal: '',
  hostOk: false,
  hostError: '',
  hostResult: null,
  toasts: [],
  offset: 0,
};

/** Connects while `init` is set. Pass null to stay disconnected. */
export function useNet(init: NetInit | null): NetState {
  const [s, setS] = useState<NetState>(EMPTY);
  const toastId = useRef(0);
  const key = init ? JSON.stringify(init) : '';

  useEffect(() => {
    if (!init) {
      setS(EMPTY);
      return;
    }
    const net = createNet(init);
    setS({ ...EMPTY, net });
    const patch = (p: Partial<NetState>) => setS((cur) => ({ ...cur, ...p }));
    net.on('world', (w: World) => patch({ world: w, offset: w.now - Date.now() }));
    net.on('board', (b: BoardView) => patch({ board: b, offset: b.now - Date.now() }));
    net.on('me', (m: Me) => patch({ me: m }));
    net.on('connect', () => patch({ online: true }));
    net.on('disconnect', () => patch({ online: false }));
    net.on('fatal', (e: { message: string }) => patch({ fatal: e.message }));
    net.on('host-ok', () => patch({ hostOk: true, hostError: '' }));
    net.on('host-error', (e: { message: string }) => patch({ hostError: e.message, hostOk: false }));
    net.on('host-result', (r: { ev: string; ok: boolean; error?: string }) => patch({ hostResult: r }));
    net.on('toast', (t: Toast) => {
      const id = ++toastId.current;
      setS((cur) => ({ ...cur, toasts: [...cur.toasts.slice(-2), { ...t, id }] }));
      setTimeout(() => setS((cur) => ({ ...cur, toasts: cur.toasts.filter((x) => x.id !== id) })), 4500);
    });
    return () => net.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return s;
}

/** Server-corrected "now", re-rendering a few times a second for countdowns. */
export function useServerNow(offset: number, everyMs = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now + offset;
}

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
