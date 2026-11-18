import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { GLOSSARY, type GlossaryKey } from '../i18n/glossary.ts';
import { usePrefs } from '../i18n/PrefsContext.tsx';

/**
 * A glossary term with an explanation tooltip (Master Spec §3.M, FE-AC-17).
 * Opens on mouse hover, keyboard focus and tap; closes on Escape, blur, mouse leave (real mouse only)
 * and a tap or click outside. The explanation is linked with aria-describedby, so screen readers read it even
 * while it is visually closed.
 */
export function Term({ k, children }: { k: GlossaryKey; children?: ReactNode }) {
  const { lang } = usePrefs();
  const entry = GLOSSARY[k];
  const tipId = useId();
  const root = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);

  // Keep the open tooltip inside the viewport (no horizontal scroll at 360 px). The shift moves the
  // layout box (`left`), not a transform: Chrome still counts a translated box's original position
  // in the page's scroll width, which caused a horizontal overflow near the right edge.
  useLayoutEffect(() => {
    if (!open || tip.current === null) {
      setShift(0);
      return;
    }
    const r = tip.current.getBoundingClientRect();
    const margin = 8;
    const vw = document.documentElement.clientWidth;
    const base = r.left - shift;
    const right = base + r.width;
    setShift(right > vw - margin ? Math.max(margin - base, vw - margin - right) : base < margin ? margin - base : 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (root.current !== null && e.target instanceof Node && !root.current.contains(e.target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <span
      className="term"
      ref={root}
      // Hover only for a real mouse: on touch, the emulated mouse events after a tap can land outside
      // the term (focus may scroll the page) and would close the tooltip right after it opened.
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
      data-testid={`term-${k}`}
    >
      <button
        type="button"
        className="term-btn"
        aria-describedby={tipId}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
      >
        {children ?? entry.name}
      </button>
      <span
        role="tooltip"
        id={tipId}
        ref={tip}
        style={shift === 0 ? undefined : { left: `${shift}px` }}
        className={open ? 'tip tip-open' : 'tip'} data-testid={`tip-${k}`} data-open={open}>
        <strong>{entry.name}</strong>: {lang === 'vi' ? entry.vi : entry.en}
      </span>
    </span>
  );
}
