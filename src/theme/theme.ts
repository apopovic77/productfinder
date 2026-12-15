import { useSyncExternalStore } from 'react';

/**
 * Themes des Productfinders. Farben, Schriften und Ecken der Oberflaeche
 * stehen als CSS-Werte in themes.css ([data-theme="…"]); hier steht, was CSS
 * nicht erreicht: die gezeichnete Buehne (Canvas) und Vorgaben im Code.
 * Ein neues Theme = ein Block in themes.css + ein Eintrag hier (docs/THEMES.md).
 */
export type ThemeId = 'racing' | 'shop';

export type CanvasTheme = {
  /** Schriften: Text, Koepfe, das grosse Wort hinter dem Produkt */
  fontLabel: string;
  fontHeading: string;
  fontWord: string;
  headingWeight: number;
  headingCase: 'uppercase' | 'none';
  /** Beschriftung unter dem Produkt */
  labelName: string;
  labelDetail: string;
  labelPrice: string;
  /** Gruppenkoepfe in der Gruppenansicht */
  groupText: string;
  /** Spaltenkoepfe in der Pivot-Ansicht, je Verlauf von/bis */
  columnText: string;
  column: [string, string];
  columnHover: [string, string];
  columnShadow: string;
  /** Deckkraft des grossen Worts, oben und Mitte (RGB 17 17 17) */
  wordAlpha: [number, number];
  /** Heller Schein hinter dem gewaehlten Produkt */
  productGlow: boolean;
  /** Ladekreis und Markierungen auf der Buehne, als "R, G, B" */
  busy: string;
  pin: string;
  /** Zweitfarbe der Icons und Ladebogen */
  accent: string;
};

export type Theme = {
  id: ThemeId;
  label: string;
  canvas: CanvasTheme;
  /** Gruppenlogo auf der Sprachauswahl, passend zum Grund */
  groupLogo: string;
  /** Ecken der Produktkarte in px; animiert, darum nicht aus CSS (--pom-r-lg) */
  cardRadius: number;
  /** Hintergrund im grossen Produktdialog; ohne Angabe waehlt das Produkt */
  stageBackground?: string;
};

const AVANT_GARDE = "'ITC Avant Garde Gothic', system-ui, sans-serif";
const POPPINS = "'Poppins', system-ui, sans-serif";

export const THEMES: Theme[] = [
  {
    id: 'racing',
    label: 'Racing (dunkel)',
    groupLogo: '/gsg-logo-2026-white.png',
    cardRadius: 6,
    canvas: {
      fontLabel: '-apple-system, "Segoe UI", sans-serif',
      fontHeading: AVANT_GARDE,
      fontWord: '"ITC Avant Garde Gothic Condensed", "Arial Narrow", sans-serif',
      headingWeight: 800,
      headingCase: 'uppercase',
      labelName: 'rgba(0, 0, 0, 0.85)',
      labelDetail: 'rgba(0, 0, 0, 0.45)',
      labelPrice: '#ff6b00',
      groupText: 'rgba(17, 17, 17, 0.88)',
      columnText: 'white',
      column: ['#1a1a1a', '#2d2d2d'],
      columnHover: ['#2d2d2d', '#404040'],
      columnShadow: 'rgba(42, 168, 239, 0.3)',
      wordAlpha: [0.085, 0.05],
      productGlow: true,
      busy: '230, 51, 18',
      pin: '255, 107, 0',
      accent: '#E8632B',
    },
  },
  {
    id: 'shop',
    label: "O'Neal Shop (hell)",
    groupLogo: '/gsg-logo-2026-black.png',
    cardRadius: 0,
    stageBackground: 'none',
    canvas: {
      fontLabel: POPPINS,
      fontHeading: POPPINS,
      fontWord: POPPINS,
      headingWeight: 600,
      headingCase: 'none',
      labelName: '#000000',
      labelDetail: 'rgba(0, 0, 0, 0.5)',
      labelPrice: '#000000',
      groupText: '#000000',
      columnText: '#000000',
      column: ['#f5f5f5', '#f5f5f5'],
      columnHover: ['#ebebeb', '#ebebeb'],
      columnShadow: 'rgba(0, 0, 0, 0)',
      wordAlpha: [0.04, 0.025],
      productGlow: false,
      busy: '0, 0, 0',
      pin: '0, 0, 0',
      accent: '#000000',
    },
  },
];

export const DEFAULT_THEME: ThemeId = 'shop';
const STORAGE_KEY = 'pf.theme';

const isThemeId = (value: string | null | undefined): value is ThemeId => THEMES.some(theme => theme.id === value);

function storedTheme(): ThemeId | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return isThemeId(value) ? value : null;
  } catch { return null; }
}

/** Reihenfolge: ?theme= in der Adresse, gemerkte Wahl, Standard. */
export function resolveTheme(href: string, stored: ThemeId | null): ThemeId {
  const requested = new URL(href).searchParams.get('theme');
  return isThemeId(requested) ? requested : stored ?? DEFAULT_THEME;
}

let current: Theme = THEMES.find(theme => theme.id === DEFAULT_THEME)!;
const listeners = new Set<() => void>();

export const currentTheme = (): Theme => current;
/** Werte der Buehne; der Renderer liest sie in jedem Bild neu. */
export const canvasTheme = (): CanvasTheme => current.canvas;

export function setTheme(id: ThemeId): void {
  current = THEMES.find(theme => theme.id === id) ?? current;
  document.documentElement.dataset.theme = current.id;
  try { window.localStorage.setItem(STORAGE_KEY, current.id); } catch { /* privat: nur diese Sitzung */ }
  // Steht das Theme im Link, muss er mitwandern, sonst gewinnt er beim Neuladen
  const url = new URL(window.location.href);
  if (url.searchParams.has('theme') && url.searchParams.get('theme') !== current.id) {
    url.searchParams.set('theme', current.id);
    window.history.replaceState(window.history.state, '', url);
  }
  listeners.forEach(notify => notify());
}

/** Vor dem ersten Zeichnen aufrufen, sonst blitzt das Standard-Theme auf. */
export function initTheme(): void {
  const stored = storedTheme();
  const id = resolveTheme(window.location.href, stored);
  switchable = stored !== null || new URL(window.location.href).searchParams.has('theme');
  current = THEMES.find(theme => theme.id === id)!;
  document.documentElement.dataset.theme = id;
  if (switchable) setTheme(id);
}

/**
 * Der Umschalter erscheint erst, wenn jemand ein Theme ueber den Link oder das
 * Dev-Overlay gewaehlt hat. Haendler sehen ihn nicht, solange O'Neal nicht
 * entschieden hat, welches Aussehen gilt.
 */
let switchable = false;
export const isThemeSwitchable = (): boolean => switchable;

const subscribe = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}
