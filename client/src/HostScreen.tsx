import { useEffect, useMemo, useState } from 'react';
import { ROW } from '../../shared/types';
import { IS_DEMO } from './net';
import { fmtClock, useNet, useServerNow } from './useNet';
import { QR, useJoinUrl } from './QR';
import { TeamDot } from './Badge';

function initialKey(): string {
  try {
    return new URLSearchParams(location.search).get('key') ?? localStorage.getItem('mid-host-key') ?? '';
  } catch {
    return '';
  }
}

/** Host console. Open /host?key=… on a laptop or phone. */
export default function HostScreen() {
  const [key, setKey] = useState(initialKey);
  const [draft, setDraft] = useState('');
  const s = useNet(key || IS_DEMO ? { role: 'host', key: key || 'demo' } : null);
  const now = useServerNow(s.offset, 500);
  const url = useJoinUrl();

  useEffect(() => {
    document.title = 'Move-In Day: Host';
  }, []);
  useEffect(() => {
    if (s.hostOk && key) {
      try {
        localStorage.setItem('mid-host-key', key);
      } catch {
        /* ignore */
      }
    }
  }, [s.hostOk, key]);

  if (!s.hostOk || !s.world || !s.net) {
    return (
      <div className="welcome">
        <div className="card hero">
          <h1>Host console</h1>
          {s.hostError || !key ? (
            <>
              <label className="field">
                <span>Host key (printed when the server starts)</span>
                <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && draft && setKey(draft.trim())} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
              </label>
              <button className="primary" disabled={!draft} onClick={() => setKey(draft.trim())}>
                Open console
              </button>
              {s.hostError && <p className="error" role="alert">{s.hostError}</p>}
            </>
          ) : (
            <p className="waiting">Connecting…</p>
          )}
        </div>
      </div>
    );
  }
  return <Console s={s} now={now} url={url} />;
}

function Num({ label, value, onChange, min = 1, max = 999, step = 1 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <label className="numfield">
      <span>{label}</span>
      <input type="number" inputMode="numeric" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))} />
    </label>
  );
}

function Console({ s, now, url }: { s: ReturnType<typeof useNet>; now: number; url: string }) {
  const world = s.world!;
  const net = s.net!;
  const [demoSec, setDemoSec] = useState(90);
  const [minTeam, setMinTeam] = useState(12);
  const [maxTeam, setMaxTeam] = useState(16);
  const [playMin, setPlayMin] = useState(18);
  const [keysMin, setKeysMin] = useState(12);
  const [relaxMin, setRelaxMin] = useState(10);
  const [q, setQ] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const act = (ev: string, payload?: unknown) => net.emit(`h:${ev}`, payload);
  const phase = world.phase;
  const last = s.hostResult;

  const plan = useMemo(() => world.plan, [world.plan]);
  const players = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return world.players.filter((r) => !ql || r[ROW.name].toLowerCase().includes(ql)).sort((a, b) => a[ROW.fixed] - b[ROW.fixed] || a[ROW.name].localeCompare(b[ROW.name]));
  }, [world.players, q]);

  return (
    <div className="host">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden>🏢</span>
          <div>
            <strong>Move-In Day host</strong>
            <small>Phase: {phase}</small>
          </div>
        </div>
        <div className="top-right">
          {!s.online && <span className="pill warn">Reconnecting…</span>}
          {phase === 'play' && <span className="pill clock">{fmtClock(world.playEndsAt - now)} left</span>}
          {phase === 'demo' && <span className="pill demo">Demo {fmtClock(world.demoEndsAt - now)}</span>}
          <a className="linkbtn" href={IS_DEMO ? '#/board' : '/board'} target={IS_DEMO ? undefined : '_blank'} rel="noreferrer">
            Open board
          </a>
        </div>
      </header>

      <main className="hostgrid">
        <section className="card">
          <h2>Players</h2>
          <div className="hstats">
            <div>
              <b>{world.count}</b>
              <span>joined</span>
            </div>
            <div>
              <b>{world.connected}</b>
              <span>online</span>
            </div>
            <div>
              <b>{world.spectators}</b>
              <span>watching</span>
            </div>
            <div>
              <b>{world.teams.length}</b>
              <span>teams</span>
            </div>
          </div>
          {(phase === 'lobby' || phase === 'demo') && (
            <div className="hqr">
              <QR url={url} size={180} />
              <p className="fine">{url}</p>
            </div>
          )}
          {phase === 'lobby' && (
            <p className="fine">
              {plan.teams > 0
                ? `If you create teams now: ${plan.teams} team${plan.teams === 1 ? '' : 's'} (${[...new Set(plan.sizes)].join(' or ')} people each).`
                : 'Waiting for players to join.'}
              {plan.warning ? ` ${plan.warning}` : ''}
            </p>
          )}
        </section>

        <section className="card">
          <h2>Controls</h2>
          {phase === 'lobby' && (
            <>
              <div className="numrow">
                <Num label="Demo seconds" value={demoSec} onChange={setDemoSec} min={30} max={300} step={10} />
                <Num label="Min team" value={minTeam} onChange={setMinTeam} min={2} max={40} />
                <Num label="Max team" value={maxTeam} onChange={setMaxTeam} min={2} max={60} />
              </div>
              <div className="btns">
                <button disabled={world.count < 2} onClick={() => act('demo', { seconds: demoSec })}>
                  1. Start demo ({demoSec}s)
                </button>
                <button className="primary" disabled={world.count < 2} onClick={() => act('teams', { min: minTeam, max: Math.max(minTeam, maxTeam) })}>
                  2. Create teams
                </button>
              </div>
              <p className="fine">Sign-up closes when you create teams. Anyone arriving later can only watch.</p>
            </>
          )}
          {phase === 'demo' && (
            <div className="btns">
              <button onClick={() => act('reopen')}>Stop demo and return to lobby</button>
            </div>
          )}
          {phase === 'ready' && (
            <>
              <div className="numrow">
                <Num label="Play minutes" value={playMin} onChange={setPlayMin} min={1} max={90} />
                <Num label="Strict swaps for (min)" value={relaxMin} onChange={setRelaxMin} min={0} max={90} />
                <Num label="Master Keys after (min)" value={keysMin} onChange={setKeysMin} min={0} max={90} />
              </div>
              <div className="btns">
                <button className="primary" onClick={() => act('start', { playSeconds: playMin * 60, keysAfterSeconds: keysMin * 60, relaxAfterSeconds: relaxMin * 60 })}>
                  3. Start the game
                </button>
                <button onClick={() => act('reopen')}>Back to lobby</button>
              </div>
              <p className="fine">Teams are shown on every phone. Give people a minute to find their teammates, then start.</p>
            </>
          )}
          {phase === 'play' && (
            <>
              <div className="btns">
                <button disabled={world.relaxed} onClick={() => act('relax')}>
                  {world.relaxed ? 'Swaps are relaxed' : `Relax swaps now (auto in ${fmtClock(world.relaxAt - now)})`}
                </button>
                <button disabled={world.keysReleased} onClick={() => act('keys')}>
                  {world.keysReleased ? 'Master Keys released' : `Release Master Keys now (auto in ${fmtClock(world.keysAt - now)})`}
                </button>
                {confirmEnd ? (
                  <>
                    <button className="danger" onClick={() => { act('end'); setConfirmEnd(false); }}>
                      Yes, end the game
                    </button>
                    <button onClick={() => setConfirmEnd(false)}>Keep playing</button>
                  </>
                ) : (
                  <button onClick={() => setConfirmEnd(true)}>End game</button>
                )}
              </div>
            </>
          )}
          {phase === 'ended' && (
            <div className="btns">
              <button className="primary" onClick={() => act('reopen')}>
                New game (back to lobby)
              </button>
            </div>
          )}
          {last && !last.ok && (
            <p className="error" role="alert">
              {last.error}
            </p>
          )}
        </section>

        {(phase === 'ready' || phase === 'play' || phase === 'ended') && (
          <section className="card wide">
            <h2>Floors</h2>
            <ul className="hteams">
              {world.teams.map((t) => (
                <li key={t.id}>
                  <TeamDot color={t.color} />
                  <b>{t.name}</b>
                  <span>
                    {t.fixed}/{t.size} fixed
                  </span>
                  <span>🔑 {t.keys}</span>
                  <span>🤝 {t.helps}</span>
                  <span>{t.slot ? `OPEN #${t.slot}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card wide">
          <h2>People</h2>
          <input type="search" value={q} placeholder="Find a name" aria-label="Find a name" onChange={(e) => setQ(e.target.value)} />
          <ul className="hplayers">
            {players.slice(0, 250).map((r) => {
              const team = world.teams[r[ROW.team]];
              return (
                <li key={r[ROW.id]} className={`${r[ROW.connected] ? '' : 'off'} ${r[ROW.fixed] ? 'fixed' : ''}`}>
                  <span className="mname">{r[ROW.name]}</span>
                  <span className="fine">{team?.name ?? ''}</span>
                  <span className="fine">{r[ROW.connected] ? '' : 'offline'}</span>
                  <span className="fine">{r[ROW.absent] ? 'absent' : r[ROW.fixed] ? 'done' : ''}</span>
                  {phase === 'play' && !r[ROW.fixed] && (
                    <button className="mini" onClick={() => act('absent', { id: r[ROW.id] })} title="Fix this person automatically. Use it when someone has left.">
                      Mark absent
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </div>
  );
}
