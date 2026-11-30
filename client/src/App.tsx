import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMsg, View } from '../../shared/team';
import { HINT_TITLE, ROLE_ICON, ROLE_LABEL } from '../../shared/types';
import type { HintRoleKey, Role } from '../../shared/types';
import { IS_DEMO, createNet, type Net } from './net';
import { FAQ, tipFor } from './faq';
import { PRESETS } from '../../shared/presets';

function getToken(): string {
  try {
    // One id per browser, so a phone that reloads gets its seat back.
    // For testing several players on one computer, open the page with ?seat=1, ?seat=2 ...
    const key = 'dm-token' + (new URLSearchParams(location.search).get('seat') ?? '');
    let t = localStorage.getItem(key);
    if (!t) {
      t = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(key, t);
    }
    return IS_DEMO ? `me-${t.slice(0, 6)}` : t;
  } catch {
    return 'p-' + Math.random().toString(36).slice(2);
  }
}

function savedCode(): string {
  try {
    return localStorage.getItem('dm-code') ?? '';
  } catch {
    return '';
  }
}
function saveCode(c: string) {
  try {
    if (c) localStorage.setItem('dm-code', c);
    else localStorage.removeItem('dm-code');
  } catch {
    /* ignore */
  }
}

function savedName(): string {
  try {
    return localStorage.getItem('dm-name') ?? '';
  } catch {
    return '';
  }
}

const ROLE_BLURB: Record<Role, string> = {
  captain: 'You are the Decision Lead. You make the final team decision. You do not see private clues, so ask other leads to publish what they know.',
  seer: 'You track what is coming next: adoption signals, stakeholder pressure, and policy shifts. Publish your clue and weigh what others share.',
  scout: 'You know what the platform and operations systems can reliably support. Publish your clue and weigh what others share.',
  scholar: 'You hold the assurance record, controls, and lessons from past rollouts. Publish your clue and weigh what others share.',
  empath: 'You understand stakeholder trust, communication risk, and adoption concerns. Publish your clue and weigh what others share.',
};

const CUTSCENE_BEATS = [
  { stage: 'Stage 1 · Situation', caption: 'Current state and immediate context.' },
  { stage: 'Stage 2 · Shift', caption: 'A new signal changes the path.' },
  { stage: 'Stage 3 · Friction', caption: 'Constraints and trade-offs emerge.' },
  { stage: 'Stage 4 · Impact', caption: 'Risks and consequences become visible.' },
  { stage: 'Stage 5 · Choice', caption: 'The team aligns before the decision.' },
];

const INTRO_BEATS = [
  { stage: 'Stage 1 · Brief', caption: 'Mission and operating context.' },
  { stage: 'Stage 2 · Pain Point', caption: 'What is currently not working.' },
  { stage: 'Stage 3 · Opportunity', caption: 'What improvement is possible now.' },
  { stage: 'Stage 4 · Constraints', caption: 'What makes this hard under pressure.' },
  { stage: 'Stage 5 · Objective', caption: 'What success looks like for this run.' },
];

type CutsceneFrame = {
  src: string;
  alt: string;
  caption: string;
  text?: string;
};

function escSvg(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function splitScene(scene: string): string[] {
  const parts = scene.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  return parts.length ? parts : [scene.trim()];
}

function stageSceneText(parts: string[], frame: number, total: number): string {
  if (!parts.length) return '';
  const safeTotal = Math.max(1, total);

  // When there are fewer sentence parts than frames, map at most one part per frame
  // to avoid repeating the same sentence across adjacent frames.
  if (parts.length <= safeTotal) {
    return parts[frame] ?? '';
  }

  const from = Math.floor((frame * parts.length) / safeTotal);
  const to = Math.floor(((frame + 1) * parts.length) / safeTotal);
  return parts.slice(from, Math.max(from + 1, to)).join(' ').trim();
}

function imageForFrame(images: string[] | undefined, frame: number): string | undefined {
  const src = images?.[frame]?.trim();
  return src ? src : undefined;
}

function makeFrameImage(title: string, stage: string, frame: number): string {
  const hue = 28 + frame * 14;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 960" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue} 70% 38%)"/>
      <stop offset="100%" stop-color="hsl(${hue + 24} 65% 18%)"/>
    </linearGradient>
  </defs>
  <rect width="720" height="960" fill="url(#g)"/>
  <rect x="40" y="48" width="640" height="864" rx="28" fill="rgba(20,12,4,0.26)" stroke="rgba(255,250,240,0.45)"/>
  <text x="72" y="132" fill="#fffaf0" font-family="Georgia, serif" font-size="34" font-weight="700">${escSvg(title)}</text>
  <text x="72" y="182" fill="#f9e9cf" font-family="Georgia, serif" font-size="26">${escSvg(stage)}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function cutsceneFrames(title: string, scene: string, images?: string[]) {
  const parts = splitScene(scene);
  return CUTSCENE_BEATS.map((beat, i) => ({
    src: imageForFrame(images, i) ?? makeFrameImage(title, beat.stage, i),
    alt: `${title} cut-scene frame ${i + 1}`,
    caption: `${beat.stage} · ${title}`,
  }));
}

function introFrames(title: string, intro: string, goal: string, images?: string[]) {
  const parts = splitScene(`${intro} Goal: ${goal}`);
  return INTRO_BEATS.map((beat, i) => ({
    src: imageForFrame(images, i) ?? makeFrameImage(title, beat.stage, i),
    alt: `${title} intro frame ${i + 1}`,
    caption: beat.caption,
    text: stageSceneText(parts, i, INTRO_BEATS.length),
  }));
}

export default function App() {
  const [net, setNet] = useState<Net | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(true);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<'game' | 'chat'>('game');
  const [helpOpen, setHelpOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const netRef = useRef<Net | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  function leave() {
    saveCode('');
    netRef.current?.close();
    netRef.current = null;
    setNet(null);
    setView(null);
    setChat([]);
    setTab('game');
    setSeen(0);
    setOnline(true);
  }

  function connect(name: string, code?: string) {
    setError('');
    try {
      localStorage.setItem('dm-name', name);
    } catch {
      /* private mode: ignore */
    }
    netRef.current?.close();
    const n = createNet({ name: name.trim() || 'Colleague', code, token: getToken() });
    netRef.current = n;
    n.on('state', (v: View) => {
      setView(v);
      if (!IS_DEMO && v.code) saveCode(v.code);
      setOffset(v.serverNow - Date.now());
    });
    n.on('chat', (m: ChatMsg) => setChat((c) => [...c.slice(-199), m]));
    n.on('chatlog', (l: ChatMsg[]) => setChat(l));
    n.on('error', (e: { message: string }) => {
      saveCode('');
      setError(e.message);
      leave();
    });
    n.on('connect', () => setOnline(true));
    n.on('disconnect', () => setOnline(false));
    setNet(n);
  }

  const unread = tab === 'chat' ? 0 : Math.max(0, chat.filter((m) => !m.system).length - seen);
  useEffect(() => {
    if (tab === 'chat') setSeen(chat.filter((m) => !m.system).length);
  }, [tab, chat]);

  if (!net || !view) {
    return (
      <>
        <Welcome onConnect={connect} error={error} connecting={!!net} onHelp={() => setHelpOpen(true)} />
        {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} tip="" />}
      </>
    );
  }

  const remaining = view.deadline ? Math.max(0, Math.ceil((view.deadline - (now + offset)) / 1000)) : 0;

  return (
    <div className="app" data-tab={tab}>
      <Header view={view} online={online} onLeave={leave} onHelp={() => setHelpOpen(true)} />
      <main className="layout">
        <section className="stage" aria-label="Game">
          {view.phase === 'lobby' && <Lobby view={view} net={net} />}
          {view.phase === 'intro' && <Intro view={view} net={net} />}
          {view.phase === 'decision' && <Decision view={view} net={net} remaining={remaining} />}
          {view.phase === 'ending' && <Ending view={view} onAgain={leave} />}
        </section>
        <FeedPanel view={view} chat={chat} net={net} active={tab === 'chat'} />
      </main>
      <nav className="tabbar" aria-label="Screens">
        <button className={tab === 'game' ? 'on' : ''} aria-current={tab === 'game'} onClick={() => setTab('game')}>
          <span aria-hidden>🎮</span> Game
        </button>
        <button className={tab === 'chat' ? 'on' : ''} aria-current={tab === 'chat'} onClick={() => setTab('chat')}>
          <span aria-hidden>💬</span> Team{unread > 0 && <b className="badge-n">{unread > 9 ? '9+' : unread}</b>}
        </button>
      </nav>
      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} tip={tipFor(view.phase, view.you.isCaptain, view.you.isLeader)} />}
    </div>
  );
}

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

function Header({ view, online, onLeave, onHelp }: { view: View; online: boolean; onLeave: () => void; onHelp: () => void }) {
  return (
    <header className="top">
      <div className="brand">
        <span className="flame" aria-hidden>🌉</span>
        <div>
          <strong>{view.title}</strong>
          <small>{IS_DEMO ? 'Practice team (runs in your browser)' : `Team ${view.code}`}</small>
        </div>
      </div>
      <div className="top-right">
        {!online && <span className="pill warn">Reconnecting…</span>}
        {view.phase === 'decision' && (
          <span className="pill">
            Decision {view.slot} of {view.total}
          </span>
        )}
        <button className="ghost help-btn" onClick={onHelp} aria-label="Help and FAQ">
          ? <span className="lbl">Help</span>
        </button>
        <button className="ghost" onClick={onLeave}>
          Leave
        </button>
      </div>
    </header>
  );
}

function Welcome({ onConnect, error, connecting, onHelp }: { onConnect: (n: string, c?: string) => void; error: string; connecting: boolean; onHelp: () => void }) {
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState('');
  const last = IS_DEMO ? '' : savedCode();
  const ok = name.trim().length > 0;
  return (
    <div className="welcome">
      <div className="card hero">
        <div className="flame big" aria-hidden>🌉</div>
        <h1>Project Bridgeline</h1>
        <p className="lead">
          A team simulation that takes about 20 minutes. One player is the Decision Lead and makes the final choice each round. The other four are
          Strategy, Operations, Risk &amp; Quality, and Stakeholder leads who each get a private clue and can publish it to the team.
        </p>
        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={20} placeholder="e.g. Priya" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && onConnect(name)} autoComplete="given-name" />
        </label>
        {IS_DEMO ? (
          <>
            <button className="primary" disabled={!ok || connecting} onClick={() => onConnect(name)}>
              Begin the practice run
            </button>
            <p className="fine">
              You play with four practice teammates who publish clues and suggest options. This preview runs in your browser; the live game uses a server
              so real teams can play together.
            </p>
          </>
        ) : (
          <>
            {last && (
              <button className="primary" disabled={!ok || connecting} onClick={() => onConnect(name, last)}>
                Rejoin team {last}
              </button>
            )}
            <button className={last ? '' : 'primary'} style={last ? { width: '100%', marginTop: 10 } : undefined} disabled={!ok || connecting} onClick={() => onConnect(name)}>
              Create a new team
            </button>
            <div className="or">or join one</div>
            <div className="row">
              <input className="code" value={code} maxLength={4} placeholder="CODE" autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} />
              <button disabled={!ok || code.length < 4 || connecting} onClick={() => onConnect(name, code)}>
                Join team
              </button>
            </div>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="ghost helplink" onClick={onHelp}>
        New here? Open Help & FAQ
        </button>
      </div>
    </div>
  );
}

function Lobby({ view, net }: { view: View; net: Net }) {
  const [pref, setPref] = useState<'random' | 'captain' | 'lead'>('random');
  const hasBots = view.members.some((m) => m.bot);
  return (
    <div className="card">
      <h2>Assemble your team</h2>
      {!IS_DEMO && (
        <div className="codebox">
          <span>Share this code with your teammates</span>
          <b>{view.code}</b>
          <ShareCode code={view.code} />
        </div>
      )}
      <ul className="members">
        {view.members.map((m) => (
          <li key={m.id} className={m.connected ? '' : 'off'}>
            <span className="avatar">{m.bot ? '🤖' : '🧑'}</span>
            <span className="mname">{m.name}</span>
            {m.id === view.you.id && <span className="tag">you</span>}
            {m.isLeader && <span className="tag gold">leader</span>}
            {m.bot && <span className="tag">practice</span>}
          </li>
        ))}
        {Array.from({ length: Math.max(0, 5 - view.members.length) }).map((_, i) => (
          <li key={`e${i}`} className="empty">
            <span className="avatar">·</span> <span className="mname">Open seat</span>
          </li>
        ))}
      </ul>
      {view.you.isLeader ? (
        <>
          {view.members.length < 5 && (
            <button className="ghost" onClick={() => net.emit('bots', { count: 5 - view.members.length })}>
              Fill empty seats with practice teammates
            </button>
          )}
          {hasBots && (
            <div className="seg" role="radiogroup" aria-label="Your role">
              <span>Your role:</span>
              {(['random', 'captain', 'lead'] as const).map((k) => (
                <button key={k} role="radio" aria-checked={pref === k} className={pref === k ? 'on' : ''} onClick={() => setPref(k)}>
                  {k === 'random' ? 'Random' : k === 'captain' ? 'Decision Lead' : 'Lead'}
                </button>
              ))}
            </div>
          )}
          <button className="primary" onClick={() => net.emit('start', pref === 'random' ? {} : { captain: pref === 'captain' })}>
            Start the game ({view.members.length} {view.members.length === 1 ? 'player' : 'players'})
          </button>
          <p className="fine">Roles are random. With fewer than five players, clues from missing roles are shared across the leads.</p>
        </>
      ) : (
        <p className="waiting">Waiting for the team leader to start…</p>
      )}
    </div>
  );
}

function ShareCode({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  const text = `Join my Project Bridgeline team. Open ${location.origin}${location.pathname} and enter the code ${code}`;
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Project Bridgeline', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } catch {
      /* cancelled or blocked: ignore */
    }
  }
  return (
    <button className="ghost sharebtn" onClick={share}>
      {done ? 'Copied' : 'Share invite'}
    </button>
  );
}

function RoleCard({ role }: { role?: Role }) {
  if (!role) return null;
  return (
    <div className="rolecard">
      <span className="ricon" aria-hidden>{ROLE_ICON[role]}</span>
      <div>
        <b>You are the {ROLE_LABEL[role]}</b>
        <p>{ROLE_BLURB[role]}</p>
      </div>
    </div>
  );
}

function Timer({ remaining, total }: { remaining: number; total: number }) {
  const pct = total ? Math.min(100, (remaining / total) * 100) : 0;
  return (
    <div className={`timer ${remaining <= 15 ? 'low' : ''}`} aria-label={`${remaining} seconds left`}>
      <div className="bar"><i style={{ width: `${pct}%` }} /></div>
      <span>{remaining}s</span>
    </div>
  );
}

function CutsceneOverlay({
  ariaLabel,
  frames,
  frame,
  onFrameChange,
  previousAriaLabel,
  nextAriaLabel,
  onComplete,
  completeLabel,
  completeDisabled = false,
  autoAdvance = false,
  autoAdvanceSeconds = 5,
  autoComplete = false,
  totalDurationSeconds,
}: {
  ariaLabel: string;
  frames: CutsceneFrame[];
  frame: number;
  onFrameChange: (frame: number) => void;
  previousAriaLabel: string;
  nextAriaLabel: string;
  onComplete: () => void;
  completeLabel: string;
  completeDisabled?: boolean;
  autoAdvance?: boolean;
  autoAdvanceSeconds?: number;
  autoComplete?: boolean;
  totalDurationSeconds?: number;
}) {
  const canBack = frame > 0;
  const canNext = frame < frames.length - 1;
  const [completeArmed, setCompleteArmed] = useState(false);
  const [advanceLeftMs, setAdvanceLeftMs] = useState(Math.max(2, autoAdvanceSeconds) * 1000);
  const frameRef = useRef(frame);
  const onFrameChangeRef = useRef(onFrameChange);
  const onCompleteRef = useRef(onComplete);
  const manualPauseUntilRef = useRef(0);

  useEffect(() => {
    frameRef.current = frame;
  }, [frame]);

  useEffect(() => {
    onFrameChangeRef.current = onFrameChange;
    onCompleteRef.current = onComplete;
  }, [onFrameChange, onComplete]);

  useEffect(() => {
    if (canNext) {
      setCompleteArmed(false);
      return;
    }
    if (autoAdvance) {
      setCompleteArmed(true);
      return;
    }
    const t = setTimeout(() => setCompleteArmed(true), 280);
    return () => clearTimeout(t);
  }, [autoAdvance, canNext, frame]);

  useEffect(() => {
    if (!autoAdvance || !totalDurationSeconds) return;
    const totalMs = Math.max(2, totalDurationSeconds) * 1000;
    const perFrameMs = totalMs / Math.max(1, frames.length);
    const started = Date.now();
    let autoStep = 0;
    setAdvanceLeftMs(totalMs);
    const t = setInterval(() => {
      const nowTs = Date.now();
      const elapsed = nowTs - started;
      const left = Math.max(0, totalMs - elapsed);
      setAdvanceLeftMs(left);
      if (
        nowTs >= manualPauseUntilRef.current
        && autoStep < frames.length - 1
        && elapsed >= (autoStep + 1) * perFrameMs
      ) {
        autoStep += 1;
        if (frameRef.current < frames.length - 1) onFrameChangeRef.current(frameRef.current + 1);
      }
      if (left > 0) return;
      clearInterval(t);
      if (autoComplete) onCompleteRef.current();
    }, 200);
    return () => clearInterval(t);
  }, [autoAdvance, autoComplete, totalDurationSeconds, frames.length]);

  useEffect(() => {
    if (!autoAdvance || totalDurationSeconds) return;
    const durationMs = Math.max(2, autoAdvanceSeconds) * 1000;
    const started = Date.now();
    setAdvanceLeftMs(durationMs);
    const t = setInterval(() => {
      const left = Math.max(0, durationMs - (Date.now() - started));
      setAdvanceLeftMs(left);
      if (left > 0) return;
      clearInterval(t);
      if (canNext) onFrameChange(Math.min(frames.length - 1, frame + 1));
      else if (autoComplete) onComplete();
    }, 200);
    return () => clearInterval(t);
  }, [autoAdvance, autoAdvanceSeconds, autoComplete, canNext, frame, frames.length, totalDurationSeconds]);

  const onManualFrameChange = (nextFrame: number) => {
    if (autoAdvance) manualPauseUntilRef.current = Date.now() + 1400;
    onFrameChange(nextFrame);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && canBack) {
        e.preventDefault();
        onManualFrameChange(Math.max(0, frame - 1));
      }
      if (e.key === 'ArrowRight' && canNext) {
        e.preventDefault();
        onManualFrameChange(Math.min(frames.length - 1, frame + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [autoAdvance, canBack, canNext, frame, frames.length, onFrameChange]);

  return (
    <div className="cutscene" role="dialog" aria-modal="true" aria-label={ariaLabel}>
      <div className="cutscene-shell">
        <div className="cutscene-stage">
          <div className="cutscene-media">
            <img src={frames[frame].src} alt={frames[frame].alt} className="cutscene-img" />
            <div className="cutscene-caption">
              <b>{frames[frame].caption}</b>
              {frames[frame].text && <p className="cutscene-stage-text">{frames[frame].text}</p>}
            </div>
            <b className="cutscene-progress">{frame + 1} / {frames.length}</b>
            {autoAdvance && (
              <span className="cutscene-advance">
                {totalDurationSeconds ? 'Scene ends in ' : 'Next in '}
                {Math.max(1, Math.ceil(advanceLeftMs / 1000))}s
              </span>
            )}
          </div>
          <div className="cutscene-nav" aria-label="Cut-scene navigation">
            <button
              className="ghost cutscene-nav-btn"
              disabled={!canBack}
              onClick={() => onManualFrameChange(Math.max(0, frame - 1))}
              aria-label={previousAriaLabel}
            >
              ← Previous
            </button>
            <button
              className="ghost cutscene-nav-btn"
              disabled={!canNext}
              onClick={() => onManualFrameChange(Math.min(frames.length - 1, frame + 1))}
              aria-label={nextAriaLabel}
            >
              Next →
            </button>
          </div>
          {!canNext && (
            <button className="primary cutscene-complete" onClick={onComplete} disabled={completeDisabled || !completeArmed}>
              {completeLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Intro({ view, net }: { view: View; net: Net }) {
  const canSkip = view.you.isCaptain || view.you.isLeader;
  const [frame, setFrame] = useState(0);
  const [cutsceneOpen, setCutsceneOpen] = useState(true);
  useEffect(() => {
    setFrame(0);
    setCutsceneOpen(true);
  }, [view.title, view.goal, view.intro]);
  const frames = useMemo(() => introFrames(view.title, view.intro, view.goal, view.introImages), [view.title, view.intro, view.goal, view.introImages]);
  const onBegin = () => {
    setCutsceneOpen(false);
    if (canSkip) net.emit('skip');
  };
  return (
    <>
      {cutsceneOpen && (
        <CutsceneOverlay
          ariaLabel="Introduction cut-scene"
          frames={frames}
          frame={frame}
          onFrameChange={setFrame}
          previousAriaLabel="Previous intro stage"
          nextAriaLabel="Next intro stage"
          onComplete={onBegin}
          completeLabel={canSkip ? 'Begin the game' : 'Waiting for leader…'}
          completeDisabled={!canSkip}
          autoAdvance
          totalDurationSeconds={25}
        />
      )}
      <div className={`card intro-card${cutsceneOpen ? ' card-hidden' : ''}`} aria-hidden={cutsceneOpen}>
        <div className="meta">
          <span className="chapter">Introduction</span>
          <span className="fine">No timer during briefing</span>
        </div>
        <h2>{view.title}</h2>
        <RoleCard role={view.you.role} />
        {!canSkip && <p className="fine">The team leader or Decision Lead starts the timer after the brief.</p>}
      </div>
    </>
  );
}

function Decision({ view, net, remaining }: { view: View; net: Net; remaining: number }) {
  const [pending, setPending] = useState('');
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setPending('');
    setFrame(0);
  }, [view.slot]);
  const node = view.node;
  if (!node) return null;
  const captain = view.you.isCaptain;
  const canStart = view.you.isCaptain || view.you.isLeader;
  const decisionStarted = view.deadline > 0;
  const maxVotes = Math.max(0, ...node.options.map((o) => o.votes));
  const frames = useMemo(() => cutsceneFrames(node.title, node.scene, node.cutsceneImages), [node.title, node.scene, node.cutsceneImages]);
  const sceneParts = useMemo(() => splitScene(node.scene), [node.scene]);
  const sceneText = stageSceneText(sceneParts, frame, frames.length);
  const readSeconds = Math.max(2, view.readSeconds ?? 5);
  const cutsceneFramesWithText = useMemo(
    () => frames.map((f) => ({ ...f, text: sceneText })),
    [frames, sceneText],
  );
  return (
    <>
      {!decisionStarted && (
        <CutsceneOverlay
          ariaLabel="Scene cut-scene"
          frames={cutsceneFramesWithText}
          frame={frame}
          onFrameChange={setFrame}
          previousAriaLabel="Previous cut-scene image"
          nextAriaLabel="Next cut-scene image"
          onComplete={() => {
            if (canStart) net.emit('skip');
          }}
          completeLabel={canStart ? 'Start decision now' : 'Waiting for leader…'}
          completeDisabled={!canStart}
          autoAdvance
          autoComplete
          totalDurationSeconds={25}
        />
      )}
      <div className={`card${decisionStarted ? '' : ' card-hidden'}`} aria-hidden={!decisionStarted}>
        <div className="meta">
          <span className="chapter">{view.chapter}</span>
          {decisionStarted ? <Timer remaining={remaining} total={view.phaseSeconds} /> : <span className="fine">Timer starts after briefing</span>}
        </div>
        <h2>{node.title}</h2>
        {view.aftermath && <p className="aftermath">{view.aftermath}</p>}

        {view.hints.length > 0 && (
          <div className="hints">
            {view.hints.map((h) => (
              <div key={h.from} className={`hint ${h.from}`}>
                <span className="hlabel">
                  <span aria-hidden>{ROLE_ICON[h.from as HintRoleKey]}</span> {HINT_TITLE[h.from as HintRoleKey]}
                  <em>only you can see this until you share it</em>
                </span>
                <p>{h.text}</p>
                <button className="ghost pub" disabled={!decisionStarted || h.published} onClick={() => net.emit('publish', { role: h.from })}>
                  {h.published ? 'Published to your team ✓' : 'Publish to team'}
                </button>
              </div>
            ))}
          </div>
        )}
        {captain && view.hints.length === 0 && <p className="fine">You are the Decision Lead: ask your leads to share their clues, then decide.</p>}

        <h3>{captain ? 'Choose the next move' : 'Recommend a move to the Decision Lead'}</h3>
        <ul className="options">
          {node.options.map((o) => {
            const selected = captain ? pending === o.id : o.mine;
            return (
              <li key={o.id}>
                <button
                  className={`opt ${selected ? 'sel' : ''} ${o.votes > 0 && o.votes === maxVotes ? 'top' : ''}`}
                  aria-pressed={selected}
                  disabled={!decisionStarted}
                  onClick={() => (captain ? setPending(o.id) : net.emit('suggest', { optionId: o.id }))}
                >
                  <span className="otext">{o.label}</span>
                  {o.votes > 0 && <span className="votes">{o.votes} {o.votes === 1 ? 'suggestion' : 'suggestions'}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {captain ? (
          <div className="actionbar">
            <button className="primary" disabled={!decisionStarted || !pending} onClick={() => net.emit('choose', { optionId: pending })}>
              Commit the team to this move
            </button>
          </div>
        ) : (
          <p className="fine">The Decision Lead decides. If time runs out, the most suggested option is chosen.</p>
        )}
      </div>
    </>
  );
}

function Ending({ view, onAgain }: { view: View; onAgain: () => void }) {
  const e = view.ending;
  if (!e) return null;
  const win = e.kind === 'true';
  return (
    <div className={`card ending ${win ? 'win' : 'lose'}`}>
      <div className="badge">{win ? 'The goal is achieved' : 'The goal slips away'}</div>
      <h2>{e.title}</h2>
      <p className="story">{e.text}</p>
      <div className="debrief">
        <b>What mattered.</b> {e.debrief}
        <div className="fine">Final choice: "{e.lastChoice}" · {e.decisions} choices made</div>
      </div>
      <button className="primary" onClick={onAgain}>
        {IS_DEMO ? 'Play again' : 'Leave the team'}
      </button>
    </div>
  );
}

function FeedPanel({ view, chat, net, active }: { view: View; chat: ChatMsg[]; net: Net; active: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [cool, setCool] = useState(false);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [chat.length, active]);
  const lobby = view.phase === 'lobby';
  const shown = PRESETS.filter((p) => (lobby ? true : p.group === 'talk'));
  function say(id: string) {
    if (cool) return;
    net.emit('say', { id });
    setCool(true);
    setTimeout(() => setCool(false), 900);
  }
  const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <aside className="chat" aria-label="Team feed" data-active={active}>
      <div className="chat-head">
        <b>Team feed</b>
        <div className="roster">
          {view.members.map((m) => (
            <span key={m.id} className={`chip ${m.connected ? '' : 'off'}`} title={m.role ? ROLE_LABEL[m.role] : ''}>
              {m.role ? ROLE_ICON[m.role] : '·'} {m.name}
            </span>
          ))}
        </div>
      </div>
      <div className="log" ref={box} aria-live="polite">
        {chat.length === 0 && <div className="msg sys">Nothing yet. Tap a message below to tell your team something.</div>}
        {chat.map((m) =>
          m.system ? (
            <div key={m.id} className="msg sys">{m.text}</div>
          ) : m.kind === 'clue' ? (
            <div key={m.id} className="msg clue">
              <span className="who">
                {m.role ? ROLE_ICON[m.role] + ' ' : ''}
                {m.name} published a clue · {time(m.ts)}
              </span>
              <span className="body">
                {m.role && <b>{HINT_TITLE[m.role as HintRoleKey]}</b>}
                {m.text}
              </span>
            </div>
          ) : (
            <div key={m.id} className={`msg ${m.from === view.you.id ? 'mine' : ''}`}>
              <span className="who">
                {m.role ? ROLE_ICON[m.role] + ' ' : ''}
                {m.name} · {time(m.ts)}
              </span>
              <span className="body">{m.text}</span>
            </div>
          ),
        )}
      </div>
      <div className="presets" role="group" aria-label="Quick messages">
        {lobby && <p className="fine">Agree when to meet, then the leader taps Start. These are the only in-game messages.</p>}
        <div className="pgrid">
          {shown.map((p) => (
            <button key={p.id} disabled={cool} onClick={() => say(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
