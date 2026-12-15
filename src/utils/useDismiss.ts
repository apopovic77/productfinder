import { useEffect, type RefObject } from 'react';

/**
 * Schliesst ein offenes Menue bei Klick daneben oder Esc. Esc schliesst nur
 * das Menue, nicht den Dialog darunter, und gibt dem Knopf den Fokus zurueck.
 * `panel`: das Menue selbst, wenn es per Portal ausserhalb von `root` haengt.
 */
export function useDismiss(open: boolean, root: RefObject<HTMLElement | null>, button: RefObject<HTMLElement | null>, close: () => void, panel?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !panel?.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      button.current?.focus();
      close();
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, root, button, close, panel]);
}
