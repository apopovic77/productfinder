import { useCallback, useRef, useState } from 'react';
import { THEMES, isThemeSwitchable, setTheme, useTheme } from '../theme/theme';
import { useDismiss } from '../utils/useDismiss';
import { Icon } from './Icon';

/** Seltenes aus der Kopfleiste in Worten statt als weiteres Symbol (owner 2026-12-15). */
export function HeaderMenu({ label, appearance, link }: {
  label: string;
  appearance: string;
  link: { label: string; href: string };
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, button, close);
  const theme = useTheme();

  return (
    <div ref={root} className="pf-header-more">
      <button ref={button} type="button" className={`pf-header-btn ${open ? 'open' : ''}`} aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(value => !value)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="pf-header-more-menu">
          <a className="pf-header-more-item" href={link.href}>{link.label}</a>
          {isThemeSwitchable() && (
            <div role="group" aria-label={appearance}>
              <div className="pf-header-more-title">{appearance}</div>
              {THEMES.map(item => (
                <button type="button" key={item.id} className="pf-header-more-item" aria-pressed={item.id === theme.id} onClick={() => { setTheme(item.id); close(); }}>
                  {item.label}
                  {item.id === theme.id && <Icon name="check" size={14} />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
