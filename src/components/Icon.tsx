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
  bookmark: <path d="M6 3h12v18l-6-5-6 5z" />,
  cart: <><circle cx="9.5" cy="20" r="1.2" /><circle cx="17.5" cy="20" r="1.2" /><path d="M2.5 3.5H6l2.3 12h10.2l2-8.5H6.7" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  columns: <path d="M5 19.5V10M12 19.5v-15M19 19.5V13" />,
  document: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></>,
  external: <path d="M7 17 17 7M8 7h9v9" />,
  grid: <path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="1" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5L5 20" /></>,
  layers: <path d="m12 3.5 9 5-9 5-9-5zM3 14.5l9 5 9-5" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  more: <><circle cx="5" cy="12" r="0.8" fill="currentColor" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /><circle cx="19" cy="12" r="0.8" fill="currentColor" /></>,
  play: <path d="M7 4v16l13-8z" fill="currentColor" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></>,
  sort: <path d="M7.5 4v16M3.5 16l4 4 4-4M16.5 20V4M12.5 8l4-4 4 4" />,
  sparkle: <path d="m11 3.5 2 5.5 5.5 2-5.5 2-2 5.5L9 13l-5.5-2L9 9zM19 16v5M16.5 18.5h5" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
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
