import { useEffect, useRef, useState, type PointerEvent, type TouchEvent } from 'react';

/** Where a team can be dropped: a card's position in the list, or 'new' for a new card. */
export type Spot = number | 'new';
const EDGE_TOP = 90, EDGE_BOTTOM = 170; // scroll when the finger gets this close to the edge (the tab bar covers the bottom)

/**
 * Drag a team by its handle onto a card. Drop spots are the elements with `data-spot`, rows are `data-team-row`.
 * A copy of the row follows the finger; the page scrolls near the top and bottom edges.
 */
export function useTeamDrag(onDrop: (teamId: string, to: Spot) => void) {
  const [drag, setDrag] = useState<{ id: string; over: Spot | null } | null>(null);
  const end = useRef<((drop: boolean) => void) | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => () => end.current?.(false), []);

  const start = (id: string, e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || end.current) return;
    const row = e.currentTarget.closest<HTMLElement>('[data-team-row]');
    if (!row) return;
    e.preventDefault();
    const handle = e.currentTarget, pointer = e.pointerId;
    handle.setPointerCapture(pointer);
    const r = row.getBoundingClientRect();
    const dy = e.clientY - r.top;
    let x = e.clientX, y = e.clientY, over: Spot | null = null, frame = 0;
    const x0 = x, y0 = y;
    const layer = document.createElement('div');
    layer.className = 'fly-layer';
    layer.setAttribute('aria-hidden', 'true');
    const copy = row.cloneNode(true) as HTMLElement;
    copy.classList.add('dragging');
    copy.classList.remove('landed');
    copy.style.width = `${r.width}px`;
    layer.append(copy);
    document.body.append(layer);

    const tick = () => {
      const up = EDGE_TOP - y, down = y - (innerHeight - EDGE_BOTTOM);
      // Only scroll once the finger heads for that edge, so picking up a team near an edge doesn't move the page.
      if (up > 0 && y < y0 - 6) scrollBy(0, -Math.min(8, up / 8));
      else if (down > 0 && y > y0 + 6) scrollBy(0, Math.min(8, down / 8));
      copy.style.transform = `translate(${r.left + (x - x0) * 0.4}px, ${y - dy}px) scale(1.03)`;
      // Look through the tab bar, so a card partly behind it still counts. Dropping on the header at the top cancels.
      const el = document.elementsFromPoint(Math.max(1, Math.min(innerWidth - 2, x)), Math.max(1, Math.min(innerHeight - 2, y))).filter((n) => !n.closest('.tabbar'))[0]?.closest<HTMLElement>('[data-spot]');
      const spot = el ? (el.dataset.spot === 'new' ? 'new' : Number(el.dataset.spot)) : null;
      if (spot !== over) { over = spot; setDrag({ id, over }); }
      frame = requestAnimationFrame(tick);
    };
    const onMove = (m: globalThis.PointerEvent) => { if (m.pointerId === pointer) { x = m.clientX; y = m.clientY; } };
    const onUp = (m: globalThis.PointerEvent) => { if (m.pointerId === pointer) { x = m.clientX; y = m.clientY; end.current?.(true); } };
    const onCancel = () => end.current?.(false);
    const onKey = (k: KeyboardEvent) => k.key === 'Escape' && end.current?.(false);
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onCancel);
    handle.addEventListener('lostpointercapture', onCancel);
    window.addEventListener('keydown', onKey);
    end.current = (dropped) => {
      end.current = null;
      cancelAnimationFrame(frame);
      if (dropped) { tick(); cancelAnimationFrame(frame); }
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onCancel);
      handle.removeEventListener('lostpointercapture', onCancel);
      window.removeEventListener('keydown', onKey);
      layer.remove();
      setDrag(null);
      if (dropped && over !== null) drop.current(id, over);
    };
    navigator.vibrate?.(10);
    setDrag({ id, over: null });
    tick();
  };
  const stop = (e: TouchEvent) => e.stopPropagation(); // dragging sideways shouldn't switch tabs
  const handle = (id: string) => ({ onPointerDown: (e: PointerEvent<HTMLElement>) => start(id, e), onTouchStart: stop, onTouchEnd: stop, onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault() });
  return { drag, handle };
}
