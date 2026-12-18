import { useEffect, useMemo, useState } from 'react';
import { api, lastAceRollover, loadCourses, loadLayouts, saveLocal } from './api';
import { dollars, type Course, type Layout } from './logic';
import { go } from './App';

export const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

export function NewRound({ courseId }: { courseId?: string }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [q, setQ] = useState('');
  const [course, setCourse] = useState<Course | null>(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    loadCourses().then((cs) => { setCourses(cs); if (courseId) setCourse(cs.find((c) => c.id === decodeURIComponent(courseId)) ?? null); }).catch((e) => setErr(e.message));
  }, [courseId]);
  const shown = useMemo(() => courses.filter((c) => (c.name + ' ' + (c.locality ?? '')).toLowerCase().includes(q.toLowerCase())), [courses, q]);

  if (course) return <RoundSettings course={course} back={() => go('new')} />;
  return (
    <section className="card">
      <h2>Pick the course</h2>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search courses" />
      {err && <p className="err">{err}</p>}
      <div className="list">
        {shown.map((c) => (
          <button key={c.id} className="row" onClick={() => go('new/' + encodeURIComponent(c.id))}>
            <span>{c.name}</span><span className="muted">{c.locality ?? ''} · {c.holes} holes{c.pars ? '' : ' · pars not set'}</span>
          </button>
        ))}
      </div>
      {adding ? <AddCourse onAdded={(c) => { setCourses([...courses, c]); go('new/' + encodeURIComponent(c.id)); }} /> :
        <button onClick={() => setAdding(true)}>Course not listed? Add it</button>}
      <p className="muted small">Course data supplied by DiscGolfAPI.</p>
    </section>
  );
}

function AddCourse({ onAdded }: { onAdded: (c: Course) => void }) {
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [holes, setHoles] = useState('');
  const [err, setErr] = useState('');
  const n = Number(holes);
  return (
    <form className="sub" onSubmit={async (e) => {
      e.preventDefault();
      try { onAdded(await api.addCourse(name, area, n, null)); } catch (x) { setErr((x as Error).message); }
    }}>
      <h3>Add a course</h3>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Course name" required />
      <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Town (optional)" />
      <input value={holes} onChange={(e) => setHoles(e.target.value)} placeholder="Number of holes" inputMode="numeric" required />
      {err && <p className="err">{err}</p>}
      <button className="primary" disabled={!name.trim() || !(n >= 1 && n <= 36)}>Add course</button>
    </form>
  );
}

export function ParsEditor({ pars, onChange }: { pars: number[]; onChange: (p: number[]) => void }) {
  return (
    <div className="pars">
      {pars.map((p, i) => (
        <label key={i}><span>{i + 1}</span>
          <select value={p} onChange={(e) => onChange(pars.map((x, j) => (j === i ? Number(e.target.value) : x)))}>
            {[2, 3, 4, 5, 6].map((v) => <option key={v}>{v}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}

function RoundSettings({ course, back }: { course: Course; back: () => void }) {
  const [holes, setHoles] = useState(course.holes);
  const [pars, setPars] = useState<number[]>(course.pars ?? Array(course.holes).fill(3));
  const [savePars, setSavePars] = useState(true);
  const [date, setDate] = useState(today());
  const [time, setTime] = useState(localStorage.getItem('gd.startTime') ?? '');
  const [entry, setEntry] = useState('5');
  const [ace, setAce] = useState('1');
  const [carry, setCarry] = useState('0');
  const [carryNote, setCarryNote] = useState('');
  const [secondBack, setSecondBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [layouts, setLayouts] = useState<Layout[]>([]);
  const [layoutId, setLayoutId] = useState('');

  useEffect(() => {
    loadLayouts(course.id).then((ls) => { setLayouts(ls); if (ls[0]) pickLayout(ls[0]); }).catch(() => {});
  }, [course.id]); // eslint-disable-line

  const pickLayout = (l: Layout | undefined) => {
    setLayoutId(l?.id ?? '');
    if (l) { setHoles(l.holes.length); setPars(l.holes.map((h) => h.par)); setSavePars(false); }
  };

  useEffect(() => {
    lastAceRollover().then((r) => {
      if (r) { setCarry(String(r.cents / 100)); setCarryNote(r.cents ? `Rolled over from ${r.from}` : `Someone aced ${r.from}`); }
    }).catch(() => setCarryNote('Couldn\'t check last round. Enter it by hand.'));
  }, []);

  const changeHoles = (h: number) => { setHoles(h); setPars((p) => Array.from({ length: h }, (_, i) => p[i] ?? 3)); };
  const cents = (s: string) => Math.round(Number(s) * 100);
  const valid = [entry, ace, carry].every((s) => s.trim() !== '' && Number(s) >= 0);

  async function create() {
    setBusy(true); setErr('');
    try {
      if (savePars && !layoutId) await api.updateCourse(course.id, holes, pars);
      const r = await api.createRound({ course_id: course.id, layout_id: layoutId || null, round_date: date, start_time: time || null, pars, entry: cents(entry), ace: cents(ace), carry: cents(carry), secondBack });
      saveLocal((l) => { l.orgKeys[r.code] = r.organizer_key; });
      localStorage.setItem('gd.startTime', time);
      go('r/' + r.code);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <section className="card">
      <button className="link-btn" onClick={back}>‹ Courses</button>
      <h2>{course.name}</h2>
      <label className="field">Date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field">Start time <input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <p className="muted small">Set it up ahead of time if you like. Open rounds show on everyone's home screen, so nobody needs the code.</p>
      <label className="field">Layout
        <select value={layoutId} onChange={(e) => pickLayout(layouts.find((l) => l.id === e.target.value))}>
          <option value="">None</option>
          {layouts.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.holes.length} holes)</option>)}
        </select>
      </label>
      <h3>Layouts here</h3>
      <div className="list">
        {layouts.map((l) => (
          <div key={l.id} className="row">
            <span>{l.name}<br /><span className="muted small">{l.holes.length} holes · par {l.holes.reduce((a, h) => a + h.par, 0)}</span></span>
            <button onClick={() => go(`layout/${encodeURIComponent(course.id)}/${l.id}`)}>Edit</button>
          </div>
        ))}
        <button onClick={() => go(`layout/${encodeURIComponent(course.id)}`)}>Make a new layout</button>
      </div>
      {!layoutId && <>
      <label className="field">Holes <input type="number" min={1} max={36} value={holes} onChange={(e) => changeHoles(Math.max(1, Math.min(36, Number(e.target.value) || 1)))} /></label>
      <h3>Pars</h3>
      {!course.pars && <p className="muted small">Pars aren't on file for this course, so every hole starts at 3. Fix any that are wrong.</p>}
      <ParsEditor pars={pars} onChange={setPars} />
      <label className="check"><input type="checkbox" checked={savePars} onChange={(e) => setSavePars(e.target.checked)} /> Save holes and pars to this course for next time</label>
      </>}
      {layoutId && <p className="muted small">Holes and pars come from the layout. You can still change a par for this round in the round's settings.</p>}
      <h3>Money</h3>
      <label className="field">Entry per player $ <input inputMode="decimal" value={entry} onChange={(e) => setEntry(e.target.value)} /></label>
      <label className="field">Ace pot per player $ <input inputMode="decimal" value={ace} onChange={(e) => setAce(e.target.value)} /></label>
      <label className="field">Ace pot carried in $ <input inputMode="decimal" value={carry} onChange={(e) => setCarry(e.target.value)} /></label>
      {carryNote && <p className="muted small">{carryNote}</p>}
      <label className="check"><input type="checkbox" checked={secondBack} onChange={(e) => setSecondBack(e.target.checked)} /> 2nd place gets their entries back (you can change this later)</label>
      {valid && <p className="muted small">1st place takes the entry pot. Ace pot starts at {dollars(cents(carry))}.</p>}
      {err && <p className="err">{err}</p>}
      <button className="primary big" disabled={busy || !valid} onClick={create}>{busy ? 'Starting…' : 'Start round'}</button>
    </section>
  );
}
