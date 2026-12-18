import { lazy, Suspense, useEffect, useState } from 'react';
import { api, configured, local, saveLocal } from './api';
import { NewRound, today } from './NewRound';
import { loadUpcoming, type UpcomingRound } from './api';
import { fmtDay, fmtTime } from './logic';
import { RoundView } from './RoundView';
// The map code only loads when someone opens the layout editor.
const LayoutEditor = lazy(() => import('./LayoutEditor').then((m) => ({ default: m.LayoutEditor })));
import { loadRound } from './api';
import { Disc } from './Icons';
import { Leaderboard } from './Roster';

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

export const go = (path: string) => { location.hash = '#/' + path; };

export function App() {
  const parts = useHash();
  if (!configured) return <Shell><p className="err">This copy isn't connected to its database yet. See the README, step 3.</p></Shell>;
  if (parts[0] === 'leaders') return <Shell><Leaderboard /></Shell>;
  if (parts[0] === 'new') return <Shell><NewRound key={parts[1] ?? ''} courseId={parts[1]} /></Shell>;
  if (parts[0] === 'layout' && parts[1]) return <Shell><Suspense fallback={<p>Loading map…</p>}><LayoutEditor key={parts.join('/')} courseId={decodeURIComponent(parts[1])} layoutId={parts[2]} /></Suspense></Shell>;
  if (parts[0] === 'r' && parts[1] && parts[2] === 'k' && parts[3]) return <Shell><OrganizerLink code={parts[1]} k={parts[3]} /></Shell>;
  if (parts[0] === 'r' && parts[1]) return <Shell><RoundView code={parts[1].toUpperCase()} /></Shell>;
  return <Shell><Home /></Shell>;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app">
      <header><a href="#/" className="brand"><Disc />Glow Doubles</a></header>
      <main>{children}</main>
      <footer>Course data supplied by DiscGolfAPI.</footer>
    </div>
  );
}

function Home() {
  const [code, setCode] = useState('');
  const recent = local().recent;
  const [upcoming, setUpcoming] = useState<UpcomingRound[] | null>(null);
  useEffect(() => {
    const load = () => loadUpcoming(today()).then(setUpcoming).catch(() => setUpcoming([]));
    load();
    const onShow = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);
  const l = local();
  return (
    <>
      {upcoming && upcoming.length > 0 && (
        <section className="card">
          <h2>Rounds</h2>
          <div className="list">
            {upcoming.map((r) => (
              <a key={r.id} className="row round-card" href={`#/r/${r.code}`}>
                <span className="when"><b className="glow">{fmtDay(r.round_date, today())}{r.start_time ? ` · ${fmtTime(r.start_time)}` : ''}</b><span>{r.course_name}</span></span>
                <span className="badges">
                  {l.me[r.code] && l.me[r.code] !== 'watch' && <b className="badge ok">you're in</b>}
                  {l.orgKeys[r.code] && <b className="badge">organizer</b>}
                  <span className="muted small">{r.playerCount} in</span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
      {recent.length > 0 && (
        <section className="card">
          <h2>Your rounds</h2>
          {recent.map((r) => (
            <a key={r.code} className="row link" href={`#/r/${r.code}`}>
              <span>{r.course}</span><span className="muted">{r.date} · {r.code}{local().orgKeys[r.code] ? ' · organizer' : ''}</span>
            </a>
          ))}
        </section>
      )}
      <section className="card">
        <h2>Organizer</h2>
        <button className="big" onClick={() => go('new')}>Start a new round</button>
      </section>
      <section className="card">
        <h2>{upcoming?.length ? 'Have a code?' : 'Join a round'}</h2>
        <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) go('r/' + code.trim().toUpperCase()); }}>
          <input className="big code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={4} autoCapitalize="characters" />
          <button className="primary big" disabled={code.trim().length < 4}>Join</button>
        </form>
        <p className="muted">Or scan the QR code on the organizer's phone.</p>
      </section>
    </>
  );
}

/** Opening the organizer link on any phone makes that phone an organizer for the round. */
function OrganizerLink({ code, k }: { code: string; k: string }) {
  const [msg, setMsg] = useState('Checking organizer link…');
  useEffect(() => {
    (async () => {
      try {
        const d = await loadRound(code);
        if (!d) return setMsg('No round with that code.');
        if (!(await api.checkOrganizer(d.round.id, k))) return setMsg("That organizer link doesn't match this round.");
        saveLocal((l) => { l.orgKeys[d.round.code] = k; });
        location.replace(`#/r/${d.round.code}`);
      } catch (e) {
        setMsg(String((e as Error).message));
      }
    })();
  }, [code, k]);
  return <p>{msg}</p>;
}
