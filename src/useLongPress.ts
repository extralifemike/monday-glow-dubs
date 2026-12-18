import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const HOLD_MS = 500;
const MOVE_PX = 10;

/** Press and hold (or right-click) to run `onHold`; a normal tap still works as usual, and scrolling never counts as a hold. */
export function useLongPress<T>(onHold: (item: T) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const clear = () => clearTimeout(timer.current);
  useEffect(() => clear, []);
  const fire = (item: T) => { clear(); if (held.current) return; held.current = true; navigator.vibrate?.(15); onHold(item); };
  return (item: T) => ({
    draggable: false,
    onPointerDown: (e: PointerEvent) => {
      clear();
      held.current = false;
      if (e.button !== 0) return;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => fire(item), HOLD_MS);
    },
    onPointerMove: (e: PointerEvent) => { if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_PX) clear(); },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    // Android opens its own link menu on a hold; show ours instead.
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); fire(item); },
    onClick: (e: MouseEvent) => { if (held.current && e.detail > 0) e.preventDefault(); held.current = false; },
  });
}
