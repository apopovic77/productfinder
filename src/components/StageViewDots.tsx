import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/** Mitte und Unterkante des Produkts auf der Buehne, in Bildschirmpixeln. */
export type StageAnchor = { centerX: number; bottom: number };

const GAP = 12;
const HEIGHT = 26;
/** Danach stehen die Striche unten mittig, falls die Buehne keine Lage kennt. */
const FALLBACK_MS = 600;

/**
 * Ansichten des Produkts als Striche direkt unter dem Produkt (owner
 * 2026-12-15, media 141325/141328/141341). Die Lage kommt je Bild aus der
 * Buehne und wird am DOM gesetzt, nicht ueber React: sie folgt Schwenk, Zoom
 * und Uebergang, ohne die Karte neu zu zeichnen. Bezug ist die Zelle des
 * Produkts, nicht das einzelne Foto, damit die Striche beim Wechsel der
 * Ansicht stehen bleiben.
 */
export function StageViewDots({ count, active, onSelect, getAnchor }: {
  count: number;
  active: number;
  onSelect: (index: number) => void;
  getAnchor?: () => StageAnchor | null;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef(getAnchor);
  anchorRef.current = getAnchor;

  useLayoutEffect(() => {
    const started = performance.now();
    let frame = 0;
    let last = '';
    const place = () => {
      const el = ref.current;
      if (el) {
        const anchor = anchorRef.current?.() ?? null;
        const top = anchor && Math.min(anchor.bottom + GAP, window.innerHeight - HEIGHT - 10);
        const next = anchor ? `${Math.round(anchor.centerX)}|${Math.round(top!)}` : 'none';
        if (next !== last && (anchor || performance.now() - started > FALLBACK_MS)) {
          last = next;
          el.style.left = anchor ? `${Math.round(anchor.centerX)}px` : '50%';
          el.style.top = anchor ? `${Math.round(top!)}px` : 'auto';
          el.style.bottom = anchor ? 'auto' : '18px';
          el.style.visibility = 'visible';
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, []);

  return createPortal(
    <div ref={ref} className="pom-view-dots" role="tablist" aria-label="Ansichten" style={{ visibility: 'hidden' }}>
      {Array.from({ length: count }, (_, idx) => (
        <button
          key={idx}
          type="button"
          role="tab"
          aria-selected={idx === active}
          aria-label={`Ansicht ${idx + 1} von ${count}`}
          className={idx === active ? 'active' : ''}
          onClick={() => onSelect(idx)}
        />
      ))}
    </div>,
    document.body,
  );
}
