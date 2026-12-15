import type { CSSProperties, ReactNode } from 'react';

/**
 * Liniensymbole der Oberflaeche (owner 2026-12-15, media 141321): keine Emojis,
 * die jedes Betriebssystem anders und bunt zeichnet. Farbe ueber currentColor,
 * Groesse ueber die Schriftgroesse (1em) oder `size`.
 */
const PATHS = {
  arrowLeft: <path d="M20 12H4M11 5l-7 7 7 7" />,
  arrowRight: <path d="M4 12h16M13 5l7 7-7 7" />,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  cart: <><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  document: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></>,
  external: <path d="M7 17 17 7M8 7h9v9" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="1" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5L5 20" /></>,
  play: <path d="M7 4v16l13-8z" fill="currentColor" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = '1em', strokeWidth = 2, style }: {
  name: IconName; size?: number | string; strokeWidth?: number; style?: CSSProperties;
}) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      style={{ flex: '0 0 auto', verticalAlign: '-0.125em', ...style }}>
      {PATHS[name]}
    </svg>
  );
}
