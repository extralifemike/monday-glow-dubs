import { useEffect, useState } from 'react';
import updates from './updates.json';
import { Sheet } from './Sheet';
import { fmtDay } from './logic';
import { today } from './NewRound';

export type Update = { v: number; date: string; notes: string[] };
/** The newest update this copy of the app has in it. */
const MINE = Math.max(...updates.map((u) => u.v));
const SEEN = 'gd.seenUpdate';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const markSeen = (v: number) => { try { localStorage.setItem(SEEN, String(v)); } catch { /* shows again next time */ } };

/** Updates to announce on opening: the ones since this phone last looked. Someone brand new to the app sees none. */
export function unseen(list: Update[], seen: string | null, usedBefore: boolean): Update[] {
  if (seen === null) return usedBefore ? list.slice(0, 1) : [];
  return list.filter((u) => u.v > Number(seen));
}

/**
 * Two pop-ups in one. "New update" when the site has a newer version than the one that's open (checked on opening and
 * on coming back to the app), and "What's new" when the phone already loaded the new version by itself.
 */
export function UpdatePopup() {
  const [newer, setNewer] = useState<Update[]>([]);
  const [later, setLater] = useState(0);
  const [fresh, setFresh] = useState(() => {
    const list = unseen(updates, read(SEEN), read('gd.local') !== null);
    if (!list.length) markSeen(MINE);
    return list;
  });
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('updates.json', { cache: 'no-store' });
        if (!r.ok) return;
        const list = (await r.json()) as Update[];
        // Scores being typed in aren't saved until the hole is, so never interrupt the Score tab.
        if (!document.querySelector('.score-tab')) setNewer(list.filter((u) => u.v > MINE));
      } catch { /* no signal: check next time */ }
    };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('hashchange', check);
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('hashchange', check); };
  }, []);

  const top = newer.length ? Math.max(...newer.map((u) => u.v)) : 0;
  if (top > later) {
    const update = () => { markSeen(top); location.reload(); };
    return (
      <Sheet title="New update" onClose={() => setLater(top)}>
        <Notes list={newer} />
        <button className="primary big" onClick={update}>Update now</button>
        <button className="big" onClick={() => setLater(top)}>Later</button>
      </Sheet>
    );
  }
  if (fresh.length) {
    const ok = () => { markSeen(MINE); setFresh([]); };
    return (
      <Sheet title="What's new" onClose={ok}>
        <Notes list={fresh} />
        <button className="primary big" onClick={ok}>Got it</button>
      </Sheet>
    );
  }
  return null;
}

function Notes({ list }: { list: Update[] }) {
  return <>{list.map((u) => (
    <div key={u.v}>
      <p className="muted small">{fmtDay(u.date, today())}</p>
      <ul className="notes">{u.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  ))}</>;
}
