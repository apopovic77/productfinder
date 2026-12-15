import { THEMES, isThemeSwitchable, setTheme, useTheme } from './theme';

/** Wechselt zum naechsten Theme; unsichtbar, solange keins gewaehlt wurde. */
export function ThemeSwitch({ className }: { className: string }) {
  const theme = useTheme();
  if (!isThemeSwitchable()) return null;
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  return (
    <button type="button" className={className} onClick={() => setTheme(next.id)}
      title={`Aussehen: ${theme.label} – wechseln zu ${next.label}`} aria-label={`Aussehen wechseln zu ${next.label}`}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
      </svg>
    </button>
  );
}

/** Auswahl im Handy-Menue, gleiche Regel fuer die Sichtbarkeit. */
export function ThemePicker() {
  const theme = useTheme();
  if (!isThemeSwitchable()) return null;
  return (
    <>
      <div className="pf-mobile-pivot-label" style={{ marginTop: 20 }}>Aussehen</div>
      <div className="pf-mobile-pivot-dims">
        {THEMES.map(item => (
          <button type="button" key={item.id} className={`pf-mobile-pivot-dim ${item.id === theme.id ? 'active' : ''}`} onClick={() => setTheme(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
