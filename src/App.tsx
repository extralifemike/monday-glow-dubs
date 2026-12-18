import { lazy, Suspense, useEffect, useState } from 'react';
import { api, configured, forget, local, saveLocal, takeRound } from './api';
import { NewRound, today } from './NewRound';
import { loadPast, loadUpcoming, loadWinners, type PastRound, type UpcomingRound } from './api';
import { fmtDay, fmtTime } from './logic';
import { RoundView } from './RoundView';
// The map code only loads when someone opens the layout editor.
const LayoutEditor = lazy(() => import('./LayoutEditor').then((m) => ({ default: m.LayoutEditor })));
import { loadRound } from './api';
import { Disc } from './Icons';
import { Leaderboard } from './Roster';
import { Sheet } from './Sheet';
import { UpdatePopup } from './UpdatePopup';
import { useLongPress } from './useLongPress';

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
      <UpdatePopup />
      <footer>Course data supplied by DiscGolfAPI.</footer>
    </div>
  );
}

function Home() {
  const [code, setCode] = useState('');
  const [held, setHeld] = useState<HeldRound | null>(null);
  const hold = useLongPress<HeldRound>(setHeld);
  const [upcoming, setUpcoming] = useState<UpcomingRound[] | null>(null);
  const [past, setPast] = useState<PastRound[]>([]);
  useEffect(() => {
    const load = () => {
      loadUpcoming(today()).then(setUpcoming).catch(() => setUpcoming([]));
      loadPast(today()).then(setPast).catch(() => {});
    };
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
              <a key={r.id} className="row round-card hold" href={`#/r/${r.code}`} {...hold({ code: r.code, course: r.course_name, date: r.round_date })}>
                <span className="when"><b className="glow">{fmtDay(r.round_date, today())}{r.start_time ? ` · ${fmtTime(r.start_time)}` : ''}</b><span>{r.course_name}</span></span>
                <span className="badges">
                  {l.me[r.code] && l.me[r.code] !== 'watch' && <b className="badge ok">you're in</b>}
                  {l.orgKeys[r.code] && <b className="badge">organizer</b>}
                  <span className="muted small">{r.playerCount} in</span>
                </span>
              </a>
            ))}
          </div>
          <p className="muted small">Organizers: press and hold a round to cancel it.</p>
        </section>
      )}
      {upcoming && past.length > 0 && <PastRounds rounds={past} hold={hold} />}
      <section className="card">
        <h2>Organizer</h2>
        <button className="big" onClick={() => go('new')}>Start a new round</button>
      </section>
      <Leaderboard home />
      <section className="card">
        <h2>{upcoming?.length ? 'Have a code?' : 'Join a round'}</h2>
        <form onSubmit={(e) => { e.preventDefault(); if (code.trim()) go('r/' + code.trim().toUpperCase()); }}>
          <input className="big code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={4} autoCapitalize="characters" />
          <button className="primary big" disabled={code.trim().length < 4}>Join</button>
        </form>
        <p className="muted">Or scan the QR code on the organizer's phone.</p>
      </section>
      {held && (
        <CancelSheet round={held} onClose={() => setHeld(null)} onCancelled={() => {
          setUpcoming((u) => u && u.filter((r) => r.code !== held.code));
          setPast((p) => p.filter((r) => r.code !== held.code));
          setHeld(null);
        }} />
      )}
    </>
  );
}

const PAST_PAGE = 10;

/** Closed until tapped. Winners load for the rounds on show. */
function PastRounds({ rounds, hold }: { rounds: PastRound[]; hold: ReturnType<typeof useLongPress<HeldRound>> }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(PAST_PAGE);
  const [winners, setWinners] = useState<Record<string, string>>({});
  const shown = rounds.slice(0, count);
  const ids = shown.map((r) => r.id).join();
  useEffect(() => {
    if (open && ids) loadWinners(ids.split(',')).then((w) => setWinners((old) => ({ ...old, ...w }))).catch(() => {});
  }, [open, ids]);
  const day = (iso: string) => fmtDay(iso, today()) + (iso.slice(0, 4) === today().slice(0, 4) ? '' : `, ${iso.slice(0, 4)}`);
  return (
    <details className="card past" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><h2>Past rounds</h2><span className="muted">{rounds.length}</span></summary>
      <div className="list">
        {shown.map((r) => (
          <a key={r.id} className="row round-card hold" href={`#/r/${r.code}`} {...hold({ code: r.code, course: r.course_name, date: r.round_date })}>
            <span className="when"><b>{day(r.round_date)}</b><span>{r.course_name}</span>
              {winners[r.id] && <span className="small glow">Won by {winners[r.id]}</span>}
            </span>
            <span className="badges">{r.status === 'open' && <b className="badge">not finished</b>}<span className="muted small">{r.code}</span></span>
          </a>
        ))}
      </div>
      {rounds.length > count && <button className="big" onClick={() => setCount(count + PAST_PAGE)}>Show more</button>}
    </details>
  );
}

type HeldRound = { code: string; course: string; date: string };

/** Press and hold a round on the home screen: its organizer can cancel it, anyone else needs the admin PIN. */
function CancelSheet({ round, onClose, onCancelled }: { round: HeldRound; onClose: () => void; onCancelled: () => void }) {
  const key = local().orgKeys[round.code];
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cancel = async () => {
    setBusy(true); setErr('');
    try {
      const d = await loadRound(round.code);
      if (!d) throw new Error('That round is gone.');
      if (d.round.status !== 'cancelled') await api.cancelRound(d.round.id, key ?? await takeRound(d.round, pin));
      forget(round.code);
      onCancelled();
    } catch (e) {
      setErr(navigator.onLine ? (e as Error).message : 'No signal. Try again when you have signal.');
      setBusy(false);
    }
  };
  return (
    <Sheet title="Cancel this round?" onClose={onClose}>
      <p><strong>{round.course}</strong> <span className="muted">{fmtDay(round.date, today())} · {round.code}</span></p>
      <p className="muted small">It drops off everyone's home screen and won't count toward the leaderboard. You can bring it back from the round's page.</p>
      <form onSubmit={(e) => { e.preventDefault(); cancel(); }}>
        {!key && <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Admin PIN" aria-label="Admin PIN" autoComplete="off" />}
        {!key && <p className="muted small">You aren't this round's organizer on this phone, so it needs the admin PIN.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="danger big" disabled={busy || (!key && !pin)}>{busy ? 'Cancelling…' : 'Cancel round'}</button>
        <button type="button" className="big" onClick={onClose}>Keep it</button>
      </form>
    </Sheet>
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
