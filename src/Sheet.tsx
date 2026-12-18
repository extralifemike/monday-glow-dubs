import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** A panel that slides up from the bottom. Tap outside it (or press Escape) to close. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // Opened by a long press, the finger is still down: ignore its release, so it can't hit a button or close the sheet.
  const armed = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return createPortal(
    <div
      className="sheet-back"
      onPointerDownCapture={() => { armed.current = true; }}
      onClickCapture={(e) => { if (!armed.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); } }}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}
