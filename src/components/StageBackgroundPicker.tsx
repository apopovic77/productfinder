import { useCallback, useRef, useState } from 'react';
import { STAGE_BACKGROUND_BASE, type StageBackgroundStyle } from '../config/stageBackgrounds';
import { useDismiss } from '../utils/useDismiss';
import { Icon } from './Icon';

/**
 * Hintergrund der Buehne: ein Knopf auf dem Bild, die Auswahl klappt als
 * Zeile daneben auf, damit das Produkt frei bleibt. Sie bleibt offen, bis man daneben klickt oder Esc drueckt, damit man
 * mehrere Hintergruende ausprobieren kann (owner 2026-12-15).
 */
export function StageBackgroundPicker({ styles, active, label, onChoose }: {
  styles: StageBackgroundStyle[];
  active: string;
  label: string;
  onChoose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, ref, button, close);

  return (
    <div ref={ref} className="pom-stage-bg">
      <button ref={button} type="button" className="pom-stage-bgbutton" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(value => !value)}>
        <Icon name="image" size={18} />
      </button>
      {open && (
        <div className="pom-stage-bgmenu" role="group" aria-label={label}>
          {styles.map(style => (
            <button key={style.id} type="button" title={style.label} aria-label={style.label} aria-pressed={active === style.id}
              className={`pom-stage-bgtile ${style.id === 'clear' ? 'is-clear' : ''} ${active === style.id ? 'active' : ''}`}
              style={style.storageIds[0] ? { backgroundImage: `url(${STAGE_BACKGROUND_BASE}/storage/media/${style.storageIds[0]}?width=120&format=webp&quality=70)` } : undefined}
              onClick={() => onChoose(style.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
