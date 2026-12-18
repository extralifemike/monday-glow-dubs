const HOLD = 180, MEET = 380, DROP = 480, GAP = 8;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const canFly = () => typeof Element.prototype.animate === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Two picked names light up, slide together, then drop to their team's row.
 * The chips that move are copies on top of the page, so a live refresh underneath can't interrupt them.
 * `saved` says whether the team was saved; `findRow` finds its row once it's on the page.
 */
export async function flyTeam(chips: HTMLElement[], saved: Promise<boolean>, findRow: () => HTMLElement | null) {
  const layer = document.createElement('div');
  layer.className = 'fly-layer';
  layer.setAttribute('aria-hidden', 'true');
  const from = chips.map((c) => c.getBoundingClientRect());
  const copies = chips.map((c, i) => {
    const el = c.cloneNode(true) as HTMLElement;
    el.classList.add('on');
    el.style.cssText = `left:${from[i].left}px;top:${from[i].top}px;width:${from[i].width}px;height:${from[i].height}px`;
    layer.append(el);
    return el;
  });
  document.body.append(layer);
  const move = (i: number, a: Keyframe, b: Keyframe, duration: number, easing: string) => copies[i].animate([a, b], { duration, easing, fill: 'forwards' }).finished;
  const at = (i: number, x: number, y: number, scale = 1) => `translate(${x - from[i].left}px, ${y - from[i].top}px) scale(${scale})`;

  try {
    await wait(HOLD);
    // Side by side, centred, halfway between where the two names were. Long names shrink to fit the screen.
    const total = from.reduce((n, r) => n + r.width, 0) + GAP * (from.length - 1);
    const fit = Math.min(1, (innerWidth - 24) / total);
    const y = from.reduce((n, r) => n + r.top, 0) / from.length;
    let x = (innerWidth - total * fit) / 2;
    const meet = from.map((r) => { const left = x; x += (r.width + GAP) * fit; return left; });
    await Promise.all(copies.map((_, i) => move(i, { transform: 'none' }, { transform: at(i, meet[i], y, fit) }, MEET, 'cubic-bezier(.3,.9,.3,1)')));

    const ok = await saved;
    let row: HTMLElement | null = null;
    for (let n = 0; ok && n < 60 && !(row = findRow()); n++) await wait(50);
    if (!row) {
      // Not saved: the names go back where they came from.
      await Promise.all(copies.map((_, i) => move(i, { transform: at(i, meet[i], y, fit) }, { transform: 'none' }, MEET, 'ease-out')));
      return;
    }
    const to = row.getBoundingClientRect();
    const floor = innerHeight - 130; // just above the tab bar, when the row is further down the page
    const toY = Math.max(0, Math.min(to.top + 4, floor));
    const s = fit * 0.8;
    let tx = to.left + 14;
    await Promise.all(copies.map((_, i) => {
      const left = tx; tx += (from[i].width + GAP) * s;
      return move(i, { transform: at(i, meet[i], y, fit), opacity: 1 }, { transform: at(i, left, toY, s), opacity: 0.25 }, DROP, 'cubic-bezier(.5,0,.3,1)');
    }));
  } finally {
    layer.remove();
  }
}
