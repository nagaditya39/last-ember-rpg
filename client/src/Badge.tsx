import { BADGES } from '../../shared/badges';

/** A badge as a coloured chip with a shape and a name, so it never relies on colour alone. */
export function Badge({ id, size = 'md', name = true }: { id: number; size?: 'sm' | 'md' | 'lg'; name?: boolean }) {
  const b = BADGES[id];
  if (!b) return <span className={`badge ${size} none`}>none</span>;
  return (
    <span className={`badge ${size}`} style={{ background: b.color, color: b.ink }} title={`${b.name} badge`}>
      <span className="glyph" aria-hidden>
        {b.glyph}
      </span>
      {name && <span className="bname">{b.name}</span>}
    </span>
  );
}

export function TeamDot({ color }: { color: string }) {
  return <span className="teamdot" style={{ background: color }} aria-hidden />;
}
