import { useEffect, useMemo, useRef, useState } from 'react';
import { BADGES } from '../../shared/badges';
import { LIST, ROW, type Me, type World } from '../../shared/types';
import { IS_DEMO, type Net } from './net';
import { fmtClock, useNet, useServerNow } from './useNet';
import { Badge, TeamDot } from './Badge';
import { FAQ, tipFor } from './faq';

// ---------------------------------------------------------------- small storage helpers

function getToken(): string {
  try {
    // One secret id per browser, so a phone that reloads gets its seat back.
    // To test several players on one computer, open the page with ?seat=1, ?seat=2 ...
    const key = 'mid-token' + (new URLSearchParams(location.search).get('seat') ?? '');
    let t = localStorage.getItem(key);
    if (!t) {
      t = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)) + Date.now().toString(36);
      localStorage.setItem(key, t);
    }
    return IS_DEMO ? `me-${t.slice(0, 8)}` : t;
  } catch {
    return 'p-' + Math.random().toString(36).slice(2);
  }
}
const seatKey = () => 'mid-joined' + (new URLSearchParams(location.search).get('seat') ?? '');
function load(k: string): string {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
}
function save(k: string, v: string) {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* private mode: ignore */
  }
}

// ---------------------------------------------------------------- root

export default function PlayerApp() {
  const [name, setName] = useState(() => load('mid-name'));
  const [joined, setJoined] = useState(() => !!load('mid-name') && load(seatKey()) === '1');
  const [error, setError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const token = useMemo(getToken, []);
  const s = useNet(joined ? { role: 'player', name, token } : null);
  const now = useServerNow(s.offset);

  useEffect(() => {
    if (s.fatal) {
      save(seatKey(), '');
      setJoined(false);
      setError(s.fatal);
    }
  }, [s.fatal]);

  function join(n: string) {
    const clean = n.trim() || 'Colleague';
    setError('');
    setName(clean);
    save('mid-name', clean);
    save(seatKey(), '1');
    setJoined(true);
  }
  function leave() {
    s.net?.emit('leave');
    save(seatKey(), '');
    setJoined(false);
  }

  if (!joined) {
    return (
      <>
        <Welcome name={name} onName={setName} onJoin={join} error={error} onHelp={() => setHelpOpen(true)} />
        {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} tip="" />}
      </>
    );
  }
  const { world, me, net } = s;
  if (!world || !me || !net) {
    return (
      <div className="welcome">
        <div className="card hero">
          <div className="big" aria-hidden>🏢</div>
          <p className="waiting">Connecting…</p>
        </div>
      </div>
    );
  }

  const team = world.teams[me.team];
  return (
    <div className="app">
      <Header world={world} me={me} online={s.online} now={now} onLeave={leave} onHelp={() => setHelpOpen(true)} />
      <Toasts items={s.toasts} />
      {me.spectator && world.phase !== 'lobby' ? (
        <Center>
          <h2>Game in progress</h2>
          <p className="lead">You joined after the teams were made, so you can watch but not play. Follow the leaderboard on the big screen.</p>
        </Center>
      ) : world.phase === 'lobby' ? (
        <Lobby world={world} me={me} />
      ) : world.phase === 'ready' ? (
        <Ready world={world} me={me} />
      ) : world.phase === 'ended' ? (
        <Ended world={world} me={me} />
      ) : (
        <Tabs world={world} me={me} net={net} now={now} demo={world.phase === 'demo'} team={team} />
      )}
      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} tip={tipFor(world.phase, me.fixed, me.spectator)} />}
    </div>
  );
}

// ---------------------------------------------------------------- chrome

function Header({ world, me, online, now, onLeave, onHelp }: { world: World; me: Me; online: boolean; now: number; onLeave: () => void; onHelp: () => void }) {
  let clock = '';
  if (world.phase === 'play') clock = fmtClock(world.playEndsAt - now);
  if (world.phase === 'demo') clock = fmtClock(world.demoEndsAt - now);
  return (
    <header className="top">
      <div className="brand">
        <span className="logo" aria-hidden>🏢</span>
        <div>
          <strong>Move-In Day</strong>
          <small>{me.teamName ? `${me.teamName} · ${me.name}` : me.name}</small>
        </div>
      </div>
      <div className="top-right">
        {!online && <span className="pill warn">Reconnecting…</span>}
        {world.phase === 'demo' && <span className="pill demo">DEMO</span>}
        {clock && (
          <span className="pill clock" aria-label="Time left">
            {clock}
          </span>
        )}
        <button className="ghost" onClick={onHelp} aria-label="Help and FAQ">
          ? <span className="lbl">Help</span>
        </button>
        <button className="ghost" onClick={onLeave}>
          Leave
        </button>
      </div>
    </header>
  );
}

function Toasts({ items }: { items: { id: number; text: string; kind: string }[] }) {
  if (!items.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <main className="center">
      <div className="card hero">{children}</div>
    </main>
  );
}

// ---------------------------------------------------------------- welcome and waiting

function Welcome({ name, onName, onJoin, error, onHelp }: { name: string; onName: (n: string) => void; onJoin: (n: string) => void; error: string; onHelp: () => void }) {
  const ok = name.trim().length > 0;
  return (
    <div className="welcome">
      <div className="card hero">
        <div className="big" aria-hidden>🏢</div>
        <h1>Move-In Day</h1>
        <p className="lead">
          The company is moving into its new campus and the access badges got mixed up. Everyone holds the wrong one. Swap badges, help other teams and open your floor.
        </p>
        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={20} placeholder="e.g. Priya" onChange={(e) => onName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && onJoin(name)} autoComplete="given-name" />
        </label>
        <button className="primary" disabled={!ok} onClick={() => onJoin(name)}>
          Join the game
        </button>
        {IS_DEMO && <p className="fine">This is a preview that runs in your browser with practice colleagues. The live game uses a server so a whole room can play together.</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="ghost helplink" onClick={onHelp}>
          New here? Open Help &amp; FAQ
        </button>
      </div>
    </div>
  );
}

function Lobby({ world, me }: { world: World; me: Me }) {
  return (
    <Center>
      <h2>You are in, {me.name}</h2>
      <div className="countbox" aria-live="polite">
        <b>{world.count}</b>
        <span>{world.count === 1 ? 'person has' : 'people have'} joined</span>
      </div>
      <p className="waiting">Waiting for the host. Your team and badge appear here when the game starts.</p>
    </Center>
  );
}

function Ready({ world, me }: { world: World; me: Me }) {
  const team = world.teams[me.team];
  const mates = world.players.filter((r) => r[ROW.team] === me.team);
  return (
    <main className="center">
      <div className="card hero ready" style={{ borderColor: me.teamColor }}>
        <p className="eyebrow">Your team</p>
        <h1 style={{ color: me.teamColor }}>{me.teamName}</h1>
        <p className="lead">
          {team?.size} people. Find each other in the room. The host will start the game soon, and then your badge appears.
        </p>
        <ul className="mates">
          {mates.map((r) => (
            <li key={r[ROW.id]} className={r[ROW.id] === me.id ? 'me' : ''}>
              {r[ROW.name]}
              {r[ROW.id] === me.id && <span className="tag">you</span>}
            </li>
          ))}
        </ul>
        <p className="waiting">Swapping starts when the host begins.</p>
      </div>
    </main>
  );
}

function Ended({ world, me }: { world: World; me: Me }) {
  const team = world.teams[me.team];
  const open = !!team && team.openedAt > 0;
  const mins = open ? fmtClock(team.openedAt - world.playStartedAt) : '';
  return (
    <Center>
      <p className="eyebrow">Game over</p>
      {open ? (
        <>
          <h1 style={{ color: me.teamColor }}>{me.teamName} is open</h1>
          <p className="lead">
            Your team finished <b>#{team.slot}</b> in {mins}.
          </p>
        </>
      ) : (
        <>
          <h1>{me.teamName || 'Thanks for playing'}</h1>
          {team && (
            <p className="lead">
              {team.fixed} of {team.size} badges were fixed when time ran out.
            </p>
          )}
        </>
      )}
      {me.helps > 0 && <p className="fine">You helped {me.helps} {me.helps === 1 ? 'person' : 'people'} on other teams along the way.</p>}
      <p className="waiting">Look at the big screen for the final standings.</p>
    </Center>
  );
}

// ---------------------------------------------------------------- tabs

type TabKey = 'me' | 'team' | 'market';
interface Filter {
  hold: number | null;
  need: number | null;
  matches: boolean;
  q: string;
}

function Tabs({ world, me, net, now, demo, team }: { world: World; me: Me; net: Net; now: number; demo: boolean; team: World['teams'][number] | undefined }) {
  const [tab, setTab] = useState<TabKey>('me');
  const [filter, setFilter] = useState<Filter>({ hold: null, need: null, matches: false, q: '' });
  const open = !!team && team.openedAt > 0;
  const readOnly = me.fixed;
  return (
    <>
      {open && (
        <div className="opened" role="status">
          <b>{me.teamName} is open.</b> Finished #{team!.slot}.
        </div>
      )}
      <RuleBar world={world} now={now} demo={demo} />
      <main className="tabpane">
        {tab === 'me' && (
          <MeTab
            me={me}
            team={team}
            demo={demo}
            onFind={() => {
              setFilter({ hold: me.need, need: null, matches: false, q: '' });
              setTab('market');
            }}
          />
        )}
        {tab === 'team' && <TeamTab world={world} me={me} net={net} demo={demo} team={team} />}
        {tab === 'market' && <Market world={world} me={me} net={net} readOnly={readOnly} filter={filter} setFilter={setFilter} />}
      </main>
      {!me.fixed && <SwapBar me={me} net={net} now={now} />}
      <nav className="tabbar" aria-label="Screens">
        {(['me', 'team', 'market'] as const).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k} onClick={() => setTab(k)}>
            <span aria-hidden>{k === 'me' ? '🪪' : k === 'team' ? '👥' : '🔄'}</span> {k === 'me' ? 'Me' : k === 'team' ? 'Team' : 'Market'}
          </button>
        ))}
      </nav>
    </>
  );
}

/** Tells everyone which swap rule is on right now. */
function RuleBar({ world, now, demo }: { world: World; now: number; demo: boolean }) {
  if (demo) return <div className="rulebar strict">Strict swaps: both of you must get the badge you need.</div>;
  if (world.relaxed) return <div className="rulebar relaxed">Relaxed swaps are on: it is enough if one of you gets the badge you need.</div>;
  return (
    <div className="rulebar strict">
      Strict swaps: both of you must get the badge you need. Relaxed in <b>{fmtClock(world.relaxAt - now)}</b>.
    </div>
  );
}

function MeTab({ me, team, demo, onFind }: { me: Me; team: World['teams'][number] | undefined; demo: boolean; onFind: () => void }) {
  return (
    <div className="stack">
      {demo && (
        <div className="demonote">
          This is the practice round. Enter the marketplace, then find someone who holds your badge and needs yours. Swap with a code. Nothing here counts.
        </div>
      )}
      {me.fixed ? (
        <div className="card done">
          <div className="check" aria-hidden>✓</div>
          <h2>You&apos;re done</h2>
          <p className="lead">
            You hold the <b>{BADGES[me.hold]?.name}</b> badge you needed.
          </p>
          <Badge id={me.hold} size="lg" />
          {!demo && team && (
            <p className="fine">
              {team.fixed} of {team.size} on your team are done. Help the others by pointing them to who holds what.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="card badgecard">
            <p className="eyebrow">You hold</p>
            <Badge id={me.hold} size="lg" />
            <p className="fine">This is the wrong badge for you.</p>
          </div>
          <div className="card badgecard need">
            <p className="eyebrow">You need</p>
            <Badge id={me.need} size="lg" />
            <button className="primary" onClick={onFind}>
              Find who holds {BADGES[me.need]?.name}
            </button>
          </div>
          <ol className="howto">
            <li>Enter the marketplace so others can find you.</li>
            <li>Meet someone who holds your badge. Both of you must be able to get what you need.</li>
            <li>One of you taps <b>Start a swap</b> and reads out the 4 character code. The other taps <b>Enter a code</b>.</li>
          </ol>
        </>
      )}
      {!demo && team && !me.fixed && (
        <p className="fine center-text">
          {team.fixed} of {team.size} on {me.teamName} are done.
        </p>
      )}
      {me.helps > 0 && <p className="fine center-text">You have helped {me.helps} {me.helps === 1 ? 'person' : 'people'} on other teams.</p>}
    </div>
  );
}

function TeamTab({ world, me, net, demo, team }: { world: World; me: Me; net: Net; demo: boolean; team: World['teams'][number] | undefined }) {
  if (demo || !team) {
    return (
      <div className="stack">
        <div className="card">
          <h2>No teams in the demo</h2>
          <p className="lead">In the real game this tab lists your teammates and the badge each holds right now.</p>
        </div>
      </div>
    );
  }
  const mates = world.players.filter((r) => r[ROW.team] === me.team).sort((a, b) => a[ROW.fixed] - b[ROW.fixed] || a[ROW.name].localeCompare(b[ROW.name]));
  const pct = team.size ? Math.round((team.fixed / team.size) * 100) : 0;
  return (
    <div className="stack">
      <div className="card">
        <div className="teamhead">
          <TeamDot color={team.color} />
          <h2>{team.name}</h2>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${pct}%`, background: team.color }} />
        </div>
        <p className="fine">
          {team.fixed} of {team.size} fixed{team.openedAt ? ` · floor open, finished #${team.slot}` : ''}
        </p>
        {world.keysReleased && (
          <div className="keys">
            <b>🔑 Master Keys: {team.keys} left</b>
            <p className="fine">Tap Use key next to a stuck teammate to fix them. Their old badge goes to the Spare shelf in Market.</p>
          </div>
        )}
      </div>
      <ul className="members">
        {mates.map((r) => {
          const isMe = r[ROW.id] === me.id;
          const fixed = r[ROW.fixed] === 1;
          return (
            <li key={r[ROW.id]} className={`${fixed ? 'fixed' : ''} ${r[ROW.connected] ? '' : 'off'}`}>
              <span className="mname">
                {r[ROW.name]}
                {isMe && <span className="tag">you</span>}
                {r[ROW.absent] === 1 && <span className="tag">away</span>}
              </span>
              <Badge id={r[ROW.hold]} size="sm" />
              {fixed ? (
                <span className="okmark" aria-label="done">✓</span>
              ) : team.keys > 0 ? (
                <button className="mini" onClick={() => net.emit('key', { target: r[ROW.id] })}>
                  Use key
                </button>
              ) : (
                <span className="okmark pending" aria-label="not done yet">…</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- marketplace

function Market({ world, me, net, readOnly, filter, setFilter }: { world: World; me: Me; net: Net; readOnly: boolean; filter: Filter; setFilter: (f: Filter) => void }) {
  const [prompt, setPrompt] = useState(false);
  const q = filter.q.trim().toLowerCase();
  const byId = useMemo(() => new Map(world.players.map((r) => [r[ROW.id], r] as const)), [world.players]);

  const rows = useMemo(() => {
    const out: { id: string; name: string; team: number; hold: number; need: number; fixesMe: boolean; fixesThem: boolean; ok: boolean; rank: number }[] = [];
    for (const l of world.listings) {
      const r = byId.get(l[LIST.id]);
      if (!r || r[ROW.id] === me.id || r[ROW.fixed]) continue;
      const hold = l[LIST.hold];
      const need = l[LIST.need];
      const fixesMe = hold === me.need;
      const fixesThem = need === me.hold;
      const ok = world.relaxed ? fixesMe || fixesThem : fixesMe && fixesThem;
      if (filter.hold !== null && hold !== filter.hold) continue;
      if (filter.need !== null && need !== filter.need) continue;
      if (filter.matches && !ok) continue;
      if (q && !r[ROW.name].toLowerCase().includes(q)) continue;
      out.push({ id: r[ROW.id], name: r[ROW.name], team: r[ROW.team], hold, need, fixesMe, fixesThem, ok, rank: fixesMe && fixesThem ? 0 : ok ? (fixesMe ? 1 : 2) : 3 });
    }
    out.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    return out;
  }, [world.listings, world.relaxed, byId, me.id, me.need, me.hold, filter.hold, filter.need, filter.matches, q]);

  const spares = world.spares.filter((s) => (filter.hold === null || s.badge === filter.hold) && filter.need === null && !q && !filter.matches);
  const types = Array.from({ length: world.badgeCount }, (_, i) => i);

  return (
    <div className="stack">
      {!readOnly && (
        <div className={`card mine ${me.listed ? 'listed' : ''}`}>
          {me.listed ? (
            <>
              <p className="eyebrow">You are in the marketplace</p>
              <div className="swapline">
                <span>You hold</span>
                <Badge id={me.listed.hold} size="sm" />
                <span>and need</span>
                <Badge id={me.listed.need} size="sm" />
              </div>
              <button className="mini" onClick={() => net.emit('unpost')}>
                Leave the marketplace
              </button>
            </>
          ) : (
            <>
              <p className="eyebrow">Not listed yet</p>
              <p className="fine">Enter the marketplace so others can find you. You say which badge you hold and which you need.</p>
              <button className="primary" onClick={() => setPrompt(true)}>
                Enter the marketplace
              </button>
            </>
          )}
        </div>
      )}
      {prompt && <ListPrompt types={types} onClose={() => setPrompt(false)} onPost={(hold, need) => { net.emit('post', { hold, need }); setPrompt(false); }} />}

      <div className="filters">
        <input type="search" value={filter.q} placeholder="Find a name" aria-label="Find a name" onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        <ChipRow label="Holds" types={types} value={filter.hold} onPick={(v) => setFilter({ ...filter, hold: v })} />
        <ChipRow label="Needs" types={types} value={filter.need} onPick={(v) => setFilter({ ...filter, need: v })} />
        <label className="toggle">
          <input type="checkbox" checked={filter.matches} onChange={(e) => setFilter({ ...filter, matches: e.target.checked })} />
          <span>Only people I can swap with right now</span>
        </label>
      </div>
      {readOnly ? (
        <p className="fine">You are done, so you cannot swap. You can still use this table to point teammates to the right person.</p>
      ) : (
        <p className="fine">Found someone? Walk over. One of you taps Start a swap and shares the code, the other taps Enter a code.</p>
      )}
      <p className="fine count" aria-live="polite">
        {rows.length} {rows.length === 1 ? 'person' : 'people'} in the marketplace
      </p>
      <ul className="mrows">
        {spares.map((s) => {
          const fits = s.badge === me.need;
          return (
            <li key={s.id} className={`mrow spare ${fits ? 'fits' : ''}`}>
              <div className="who">
                <b>Spare shelf</b>
                <small>Anyone who needs it can take it</small>
              </div>
              <Badge id={s.badge} size="sm" />
              <span className="arrow" aria-hidden>→</span>
              <span className="fine">any</span>
              <div className="act">
                {fits && !readOnly ? (
                  <button className="mini go" onClick={() => net.emit('claim', { id: s.id })}>
                    Claim
                  </button>
                ) : (
                  <span className="fine">-</span>
                )}
              </div>
            </li>
          );
        })}
        {rows.map((r) => {
          const team = world.teams[r.team];
          const note = r.rank === 0 ? 'Perfect match' : r.ok ? (r.fixesMe ? 'Fixes you' : 'Fixes them') : r.fixesMe || r.fixesThem ? 'One-sided: not yet' : '';
          return (
            <li key={r.id} className={`mrow ${r.rank === 0 ? 'both' : r.ok ? 'fits' : ''} ${r.ok ? '' : 'dim'}`}>
              <div className="who">
                <b>{r.name}</b>
                <small>
                  {team ? (
                    <>
                      <TeamDot color={team.color} /> {team.name}
                    </>
                  ) : (
                    ''
                  )}
                </small>
              </div>
              <Badge id={r.hold} size="sm" />
              <span className="arrow" aria-hidden>→</span>
              <Badge id={r.need} size="sm" name={false} />
              <div className="act">{note && <span className={`note ${r.rank === 0 ? 'both' : ''}`}>{note}</span>}</div>
            </li>
          );
        })}
      </ul>
      {!rows.length && !spares.length && <p className="waiting">Nobody matches these filters yet.</p>}
    </div>
  );
}

/** Small prompt: "I hold this badge and I need that badge". The server checks it matches the truth. */
function ListPrompt({ types, onClose, onPost }: { types: number[]; onClose: () => void; onPost: (hold: number, need: number) => void }) {
  const [hold, setHold] = useState<number | null>(null);
  const [need, setNeed] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet prompt" role="dialog" aria-modal="true" aria-label="Enter the marketplace" tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Enter the marketplace</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        <div className="sheet-body">
          <p className="fine">Tell everyone which badge you have and which one you need. Check your Me tab if you are not sure.</p>
          <BadgePicker label="I hold" types={types} value={hold} onPick={setHold} />
          <BadgePicker label="I need" types={types} value={need} onPick={setNeed} />
          <button className="primary" disabled={hold === null || need === null || hold === need} onClick={() => hold !== null && need !== null && onPost(hold, need)}>
            Post to the marketplace
          </button>
        </div>
      </div>
    </div>
  );
}

function BadgePicker({ label, types, value, onPick }: { label: string; types: number[]; value: number | null; onPick: (v: number) => void }) {
  return (
    <fieldset className="picker">
      <legend>{label}</legend>
      <div className="pickgrid">
        {types.map((t) => (
          <button key={t} type="button" className={`pick ${value === t ? 'on' : ''}`} aria-pressed={value === t} onClick={() => onPick(t)}>
            <Badge id={t} size="sm" />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ChipRow({ label, types, value, onPick }: { label: string; types: number[]; value: number | null; onPick: (v: number | null) => void }) {
  return (
    <div className="chiprow" role="group" aria-label={`Filter by badge ${label.toLowerCase()}`}>
      <span className="chiplabel">{label}</span>
      <button className={`chip all ${value === null ? 'on' : ''}`} aria-pressed={value === null} onClick={() => onPick(null)}>
        All
      </button>
      {types.map((t) => (
        <button key={t} className={`chip ${value === t ? 'on' : ''}`} aria-pressed={value === t} aria-label={`${BADGES[t].name} badge`} onClick={() => onPick(value === t ? null : t)} style={{ background: BADGES[t].color, color: BADGES[t].ink }}>
          {BADGES[t].glyph}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- swap bar (codes)

/**
 * The in-person swap. Player A taps Start a swap and reads out the code. Player B taps
 * Enter a code, types it, sees what they give and get, and confirms.
 */
function SwapBar({ me, net, now }: { me: Me; net: Net; now: number }) {
  const [entering, setEntering] = useState(false);
  const [code, setCode] = useState('');
  const inc = me.incoming[0];
  const out = me.outgoing;
  const left = (t: number) => Math.max(0, Math.ceil((t - now) / 1000));
  useEffect(() => {
    if (inc) setEntering(false);
  }, [inc?.id]);

  if (inc) {
    return (
      <div className="dock" role="region" aria-label="Confirm swap">
        <div className="req">
          <b>
            Swap with {inc.fromName}
            {inc.fromTeam ? ` (${inc.fromTeam})` : ''}?
          </b>
          <div className="swapline">
            <span>You give</span>
            <Badge id={inc.give} size="sm" />
            <span>You get</span>
            <Badge id={inc.get} size="sm" />
          </div>
          <p className="fine">
            {inc.fixesYou && inc.fixesThem ? 'This fixes both of you.' : inc.fixesYou ? 'This fixes you.' : `This fixes ${inc.fromName}. You get a different wrong badge, but your help counts for your team.`} ({left(inc.expiresAt)}s)
          </p>
          <div className="reqbtns">
            <button className="primary" onClick={() => net.emit('respond', { id: inc.id, accept: true })}>
              Confirm swap
            </button>
            <button onClick={() => net.emit('respond', { id: inc.id, accept: false })}>Decline</button>
          </div>
        </div>
      </div>
    );
  }

  if (out) {
    return (
      <div className="dock" role="region" aria-label="Your swap code">
        <div className="req">
          {out.locked ? (
            <>
              <b>{out.toName} entered your code</b>
              <div className="swapline">
                <span>You give</span>
                <Badge id={out.give} size="sm" />
                <span>You get</span>
                <Badge id={out.get} size="sm" />
              </div>
              <p className="fine">Waiting for them to confirm. ({left(out.expiresAt)}s)</p>
            </>
          ) : (
            <>
              <p className="fine">Read this code to the person you met</p>
              <div className="bigcode" aria-label={`Swap code ${out.code.split('').join(' ')}`}>
                {out.code}
              </div>
              <p className="fine">Waiting for them to enter it. ({left(out.expiresAt)}s)</p>
            </>
          )}
          <button className="mini" onClick={() => net.emit('cancel')}>
            Cancel swap
          </button>
        </div>
      </div>
    );
  }

  if (entering) {
    const go = () => {
      if (code.length === 4) {
        net.emit('enter', { code });
        setCode('');
      }
    };
    return (
      <div className="dock" role="region" aria-label="Enter a swap code">
        <div className="req">
          <b>Enter the code the other person shows</b>
          <div className="codeentry">
            <input
              className="codeinput"
              value={code}
              maxLength={4}
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder="ABCD"
              aria-label="4 character swap code"
              autoFocus
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
              onKeyDown={(e) => e.key === 'Enter' && go()}
            />
            <button className="primary" disabled={code.length < 4} onClick={go}>
              Check code
            </button>
          </div>
          <button className="mini" onClick={() => { setEntering(false); setCode(''); }}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="dock swapbtns" role="region" aria-label="Swap">
      <button className="primary" onClick={() => net.emit('start')}>
        Start a swap
      </button>
      <button onClick={() => setEntering(true)}>Enter a code</button>
    </div>
  );
}

// ---------------------------------------------------------------- help

function HelpSheet({ onClose, tip }: { onClose: () => void; tip: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Help and FAQ" tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Help &amp; FAQ</h2>
          <button className="ghost" onClick={onClose} aria-label="Close help">
            Close
          </button>
        </div>
        <div className="sheet-body">
          {tip && (
            <div className="tip">
              <b>Right now.</b> {tip}
            </div>
          )}
          {FAQ.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              {g.items.map((it) => (
                <details key={it.q} className="faq">
                  <summary>{it.q}</summary>
                  <p>{it.a}</p>
                </details>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
