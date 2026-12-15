import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { THEMES, isThemeSwitchable, setTheme, useTheme } from '../theme/theme';
import { useDismiss } from '../utils/useDismiss';
import { Icon } from './Icon';

/**
 * Seltenes aus der Kopfleiste in Worten statt als weiteres Symbol (owner
 * 2026-12-15). Das Menue haengt am body, sonst laege es hinter der Produktkarte.
 */
export function HeaderMenu({ label, appearance, link }: {
  label: string;
  appearance: string;
  link: { label: string; href: string };
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, right: 0 });
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, root, button, close, panel);
  useEffect(() => { if (open) panel.current?.querySelector<HTMLElement>('a, button')?.focus(); }, [open]);
  const theme = useTheme();

  const toggle = () => {
    const rect = button.current!.getBoundingClientRect();
    setPlace({ top: rect.bottom + 8, right: document.documentElement.clientWidth - rect.right });
    setOpen(value => !value);
  };

  return (
    <div ref={root} className="pf-header-more">
      <button ref={button} type="button" className={`pf-header-btn ${open ? 'open' : ''}`} aria-expanded={open} aria-label={label} title={label} onClick={toggle}>
        <Icon name="more" />
      </button>
      {open && createPortal(
        <div ref={panel} className="pf-header-more-menu" style={place}>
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
        </div>,
        document.body,
      )}
    </div>
  );
}
