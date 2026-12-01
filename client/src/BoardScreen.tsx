import { useEffect } from 'react';
import { useNet, useServerNow, fmtClock } from './useNet';
import { QR, useJoinUrl } from './QR';
import { TeamDot } from './Badge';
import type { BoardTeam, BoardView } from '../../shared/types';

/** Read-only big-screen view. Open /board on the projector. */
export default function BoardScreen() {
  const s = useNet({ role: 'board' });
  const now = useServerNow(s.offset, 500);
  const url = useJoinUrl();
  useEffect(() => {
    document.title = 'Move-In Day: Leaderboard';
  }, []);
  const b = s.board;
  if (!b) {
    return (
      <div className="board">
        <p className="bwait">Connecting to the game…</p>
      </div>
    );
  }
  const pre = b.phase === 'lobby' || b.phase === 'demo';
  return (
    <div className="board">
      <BoardHeader b={b} now={now} online={s.online} />
      {pre ? <JoinScreen b={b} url={url} now={now} /> : b.phase === 'ready' ? <ReadyScreen b={b} /> : <Leaderboard b={b} />}
    </div>
  );
}

function BoardHeader({ b, now, online }: { b: BoardView; now: number; online: boolean }) {
  let right = '';
  if (b.phase === 'play') right = `${fmtClock(b.playEndsAt - now)} left`;
  const rule = b.phase === 'play' ? (b.relaxed ? 'Relaxed swaps: one of you getting the right badge is enough' : `Strict swaps: both must get their badge. Relaxed in ${fmtClock(b.relaxAt - now)}`) : '';
  if (b.phase === 'demo') right = `Demo ends in ${fmtClock(b.demoEndsAt - now)}`;
  if (b.phase === 'ended') right = 'Final results';
  return (
    <header className="bhead">
      <div>
        <h1>🏢 Move-In Day</h1>
        <p>Everyone has the wrong badge. Swap, help other floors, and open yours.</p>
      </div>
      <div className="bright">
        {!online && <span className="pill warn">Reconnecting…</span>}
        {rule && <span className={`brule ${b.relaxed ? 'relaxed' : 'strict'}`}>{rule}</span>}
        {right && <span className="bclock">{right}</span>}
      </div>
    </header>
  );
}

function JoinScreen({ b, url, now }: { b: BoardView; url: string; now: number }) {
  return (
    <main className="bjoin">
      <section className="bqr">
        <QR url={url} size={360} />
        <p className="burl">{url.replace(/^https?:\/\//, '')}</p>
        <p className="bhint">Scan with your phone camera and type your name</p>
      </section>
      <section className="bcount">
        {b.phase === 'demo' ? (
          <>
            <p className="eyebrow">Demo round</p>
            <div className="bignum">{fmtClock(b.demoEndsAt - now)}</div>
            <p>Practice swapping. Nothing here counts.</p>
          </>
        ) : (
          <>
            <p className="eyebrow">Waiting room</p>
            <div className="bignum">{b.count}</div>
            <p>{b.count === 1 ? 'person has' : 'people have'} joined</p>
          </>
        )}
        <ol className="bsteps">
          <li>Scan the code and join</li>
          <li>Wait for your team to be assigned</li>
          <li>Swap badges until everyone on your team holds the right one</li>
          <li>Help other teams too. It earns you Best Neighbour</li>
        </ol>
      </section>
    </main>
  );
}

function ReadyScreen({ b }: { b: BoardView }) {
  return (
    <main className="bready">
      <p className="eyebrow">Teams are ready</p>
      <h2>{b.teams.length} floors, {b.count} people</h2>
      <p>Find your teammates in the room. The game starts when the host says go.</p>
      <ul className="bfloors">
        {[...b.teams].sort((a, c) => a.id - c.id).map((t) => (
          <li key={t.id}>
            <TeamDot color={t.color} />
            <b>{t.name}</b>
            <span>{t.size} people</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Leaderboard({ b }: { b: BoardView }) {
  const best = b.teams.find((t) => t.id === b.bestNeighbour);
  const open = b.teams.filter((t) => t.slot > 0).length;
  const pct = b.total ? Math.round((b.fixedTotal / b.total) * 100) : 0;
  return (
    <main className="blive">
      <section className="bmain">
        <div className="bstats">
          <div>
            <b>{open}</b>
            <span>of {b.teams.length} floors open</span>
          </div>
          <div>
            <b>{pct}%</b>
            <span>
              {b.fixedTotal} of {b.total} badges fixed
            </span>
          </div>
          <div className="bn">
            <b>{best ? best.name : 'None yet'}</b>
            <span>{b.phase === 'ended' ? 'Best Neighbour award' : 'Best Neighbour right now'}</span>
          </div>
        </div>
        <ol className="brows">
          {b.teams.map((t, i) => (
            <Row key={t.id} t={t} rank={i + 1} best={t.id === b.bestNeighbour} start={b.playStartedAt} />
          ))}
        </ol>
        {b.phase === 'ended' && best && (
          <p className="bfinal">
            🤝 <b>{best.name}</b> is the Best Neighbour with {best.helps} {best.helps === 1 ? 'help' : 'helps'} to other floors.
          </p>
        )}
      </section>
      <aside className="bticker" aria-label="Live events">
        <h2>Live</h2>
        <ul>
          {[...b.ticker].reverse().map((e, i) => (
            <li key={`${e.t}-${i}`} className={e.kind}>
              <time>{fmtClock(Math.max(0, e.t - b.playStartedAt))}</time>
              {e.text}
            </li>
          ))}
        </ul>
        <p className="bfoot">
          {b.connected} of {b.count} phones online
        </p>
      </aside>
    </main>
  );
}

function Row({ t, rank, best, start }: { t: BoardTeam; rank: number; best: boolean; start: number }) {
  const done = t.slot > 0;
  return (
    <li className={`brow ${done ? 'done' : ''}`} style={{ ['--tc' as string]: t.color }}>
      <span className="brank">{done ? `#${t.slot}` : rank}</span>
      <span className="bname">
        <TeamDot color={t.color} /> {t.name}
        {best && <em className="bnbadge">🤝 Best Neighbour</em>}
      </span>
      <span className="bbar" role="progressbar" aria-valuenow={t.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.name} progress`}>
        <i style={{ width: `${t.pct}%` }} />
      </span>
      <span className="bnum">
        {t.fixed}/{t.size} · {t.pct}%
      </span>
      <span className="bhelps" title="Helps to other floors">
        🤝 {t.helps}
      </span>
      <span className="bstatus">{done ? `OPEN ${fmtClock(t.openedAt - start)}` : 'working'}</span>
    </li>
  );
}
