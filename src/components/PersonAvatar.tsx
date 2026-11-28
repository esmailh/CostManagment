import type { CSSProperties } from 'react';

/** Number of categorical colours defined in theme.css (`--c1` … `--c8`). */
const PALETTE_SIZE = 8;

/** Stable colour per name, so a person keeps the same bubble everywhere. */
function colorIndex(name: string): number {
  let hash = 0;
  for (const char of name) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003;
  }
  return hash % PALETTE_SIZE;
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '؟';
  if (words.length === 1) return words[0].slice(0, 2);
  return `${words[0][0]}${words[1][0]}`;
}

interface PersonAvatarProps {
  name: string;
  /** Pixel diameter; text scales with it. */
  size?: number;
  /** Dim the bubble while the name is still empty in a form. */
  muted?: boolean;
}

/** Coloured initials bubble for a person; the app owner is rendered with the name «من». */
export function PersonAvatar({ name, size = 36, muted }: PersonAvatarProps) {
  const style = {
    width: size,
    height: size,
    fontSize: Math.max(10, Math.round(size * 0.36)),
    '--avatar-color': `var(--c${colorIndex(name || 'me') + 1})`,
  } as CSSProperties;

  return (
    <span
      className={`person-avatar${muted ? ' person-avatar--muted' : ''}`}
      style={style}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}
