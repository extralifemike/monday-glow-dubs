import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api, loadCourse, loadLayouts } from './api';
import { blankLayoutHoles, holeLength, playTwice, moveHole, resolveHole, type Course, type LatLon, type Layout, type LayoutHole } from './logic';
import { go } from './App';

// Public-domain aerial imagery from USGS (US only), with OpenStreetMap as the plain map.
const LAYERS = {
  Aerial: () => L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 20, attribution: 'Imagery: U.S. Geological Survey, National Geospatial Program',
  }),
  Map: () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }),
};
const KNOXVILLE: LatLon = [35.9606, -83.9207];
type Mode = 'tee' | 'basket';

const pin = (kind: Mode, label: string, on: boolean) =>
  L.divIcon({ className: '', html: `<div class="pin ${kind}${on ? ' on' : ''}">${kind === 'tee' ? 'T' : 'B'}${label}</div>`, iconSize: [34, 24], iconAnchor: [17, 12] });

export function LayoutEditor({ courseId, layoutId }: { courseId: string; layoutId?: string }) {
  const [course, setCourse] = useState<Course | null>(null);
  const [id, setId] = useState<string | null>(layoutId ?? null);
  const [name, setName] = useState('Glow');
  const [holes, setHoles] = useState<LayoutHole[]>([]);
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState<Mode>('tee');
  const [layer, setLayer] = useState<keyof typeof LAYERS>('Aerial');
  const [msg, setMsg] = useState('');
  const [dirty, setDirty] = useState(false);
  const [others, setOthers] = useState<Layout[]>([]);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const drawn = useRef<L.LayerGroup | null>(null);
  const tap = useRef<(p: LatLon) => void>(() => {});

  // Load the course and the layout being edited.
  useEffect(() => {
    (async () => {
      try {
        const c = await loadCourse(courseId);
        setCourse(c);
        const all = await loadLayouts(courseId);
        setOthers(all.filter((x) => x.id !== layoutId));
        const l = layoutId ? all.find((x) => x.id === layoutId) : null;
        if (l) { setName(l.name); setHoles(l.holes); } else if (c) setHoles(blankLayoutHoles(c.holes, c.pars));
      } catch (e) { setMsg((e as Error).message); }
    })();
  }, [courseId, layoutId]);

  // Make the map once.
  useEffect(() => {
    if (!mapEl.current || map.current) return;
    const m = L.map(mapEl.current, { zoomControl: true }).setView(KNOXVILLE, 12);
    drawn.current = L.layerGroup().addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => tap.current([e.latlng.lat, e.latlng.lng]));
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (!map.current) return;
    tiles.current?.remove();
    tiles.current = LAYERS[layer]().addTo(map.current);
  }, [layer]);

  // Center on the course (or the first placed point) once it loads.
  const centered = useRef(false);
  useEffect(() => {
    if (!map.current || centered.current || !course) return;
    const first = holes.flatMap((h) => [h.tee, h.basket]).find(Boolean) as LatLon | undefined;
    const c = first ?? (course.lat != null && course.lon != null ? [course.lat, course.lon] as LatLon : null);
    if (c) { map.current.setView(c, 18); centered.current = true; }
  }, [course, holes]);

  const place = (p: LatLon, kind: Mode = mode) => {
    if (holes[sel]?.same_as) return setMsg(`Hole ${holes[sel].label} uses hole ${holes[holes[sel].same_as! - 1]?.label}'s tee and basket. Tap "Give it its own spots" first.`);
    setHoles((hs) => hs.map((h, i) => (i === sel ? { ...h, [kind]: p } : h)));
    setDirty(true);
    if (kind === 'tee') setMode('basket');
    else if (sel < holes.length - 1) { setSel(sel + 1); setMode('tee'); }
  };
  tap.current = (p) => place(p);

  // Draw tees, baskets and the line between them.
  useEffect(() => {
    const g = drawn.current;
    if (!g) return;
    g.clearLayers();
    holes.forEach((h, i) => {
      if (h.same_as) return; // drawn by the hole it repeats
      const on = i === sel || holes[sel]?.same_as === i + 1;
      if (h.tee && h.basket) L.polyline([h.tee, h.basket], { color: on ? '#7dff5a' : '#ffffff', weight: on ? 4 : 2, dashArray: on ? undefined : '6 6', opacity: 0.9 }).addTo(g);
      for (const kind of ['tee', 'basket'] as Mode[]) {
        const p = h[kind];
        if (!p) continue;
        const mk = L.marker(p, { icon: pin(kind, h.label, on), draggable: true }).addTo(g);
        mk.on('click', () => { setSel(i); setMode(kind); });
        mk.on('dragend', () => {
          const ll = mk.getLatLng();
          setHoles((hs) => hs.map((x, j) => (j === i ? { ...x, [kind]: [ll.lat, ll.lng] } : x)));
          setDirty(true);
        });
      }
    });
  }, [holes, sel]);

  const gps = (kind: Mode) => {
    if (!navigator.geolocation) return setMsg("This phone can't share its location.");
    setMsg('Finding you…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: LatLon = [pos.coords.latitude, pos.coords.longitude];
        place(p, kind);
        map.current?.setView(p, Math.max(map.current.getZoom(), 18));
        setMsg(`Placed within about ${Math.round(pos.coords.accuracy * 3.28084)} ft.`);
      },
      (e) => setMsg(e.code === 1 ? 'Location is turned off for this site. Allow it in your browser settings, or tap the map instead.' : "Couldn't get your location. Tap the map instead."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };

  const edit = (change: Partial<LayoutHole>) => { setHoles((hs) => hs.map((h, i) => (i === sel ? { ...h, ...change } : h))); setDirty(true); };
  const addHole = () => { setHoles((hs) => [...hs, { label: String(hs.length + 1), par: 3, tee: null, basket: null }]); setSel(holes.length); setMode('tee'); setDirty(true); };
  const removeHole = () => {
    if (holes.length <= 1 || !confirm(`Delete hole ${holes[sel].label} from this layout?`)) return;
    const gone = sel + 1; // repeats of the deleted hole get their own spots; later references shift down
    setHoles((hs) => hs.filter((_, i) => i !== sel).map((x) => (!x.same_as ? x : { ...x, same_as: x.same_as === gone ? null : x.same_as > gone ? x.same_as - 1 : x.same_as })));
    setSel(Math.max(0, sel - 1)); setDirty(true);
  };
  const move = (to: number) => { setHoles((hs) => moveHole(hs, sel, to)); setSel(to); setDirty(true); };
  const saveCopy = async () => {
    try {
      const l = await api.saveLayout(null, courseId, `${name.trim()} copy`.slice(0, 60), holes);
      setDirty(false); go(`layout/${encodeURIComponent(courseId)}/${l.id}`);
    } catch (e) { setMsg((e as Error).message); }
  };
  const del = async () => {
    if (!id || !confirm(`Delete the layout "${name}"? Rounds already played keep their holes and scores.`)) return;
    try { await api.deleteLayout(id); go(`new/${courseId}`); } catch (e) { setMsg((e as Error).message); }
  };
  const save = async () => {
    try {
      const l = await api.saveLayout(id, courseId, name, holes);
      setId(l.id); setDirty(false); setMsg('Layout saved.');
    } catch (e) { setMsg(navigator.onLine ? (e as Error).message : 'No signal. Your changes are still here; save again when you have signal.'); }
  };

  const h = holes[sel];
  const len = holeLength(resolveHole(holes, sel));
  // Holes in this course's other layouts that already have a tee and a basket.
  const copyable = others.flatMap((o) => o.holes.map((_, i) => ({ key: `${o.id}:${i}`, name: `${o.name} hole ${o.holes[i].label}`, hole: resolveHole(o.holes, i)! })))
    .filter((x) => x.hole.tee && x.hole.basket);
  const copyFrom = (key: string) => {
    const c = copyable.find((x) => x.key === key);
    if (!c) return;
    setHoles((hs) => hs.map((x, i) => (i === sel ? { ...x, tee: c.hole.tee, basket: c.hole.basket, same_as: null } : x)));
    setDirty(true);
    if (sel < holes.length - 1) { setSel(sel + 1); setMode('tee'); }
  };
  const twice = () => {
    if (holes.length > 18 || !confirm(`Add holes ${holes.length + 1} to ${holes.length * 2}, played from the same tees and baskets as 1 to ${holes.length}?`)) return;
    setHoles(playTwice(holes)); setDirty(true);
  };
  return (
    <section className="card layout-editor">
      <button className="link-btn" onClick={() => (!dirty || confirm('Leave without saving?')) && go(`new/${courseId}`)}>‹ Back to the round</button>
      <h2>{course?.name ?? 'Layout'}</h2>
      <label className="field">Layout name <input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} maxLength={60} /></label>
      <div className="holes">
        {holes.map((x, i) => (
          <button key={i} className={(i === sel ? 'on ' : '') + (holeLength(resolveHole(holes, i)) != null ? 'done' : '')} onClick={() => { setSel(i); setMode(x.tee ? 'basket' : 'tee'); }}>{x.label}</button>
        ))}
        <button onClick={addHole}>+</button>
      </div>
      {holes.length <= 18 && !holes.some((x) => x.same_as) && <button onClick={twice}>Play these holes twice</button>}
      <div className="map-wrap">
        <div ref={mapEl} className="map" />
        <div className="map-layers">{(Object.keys(LAYERS) as (keyof typeof LAYERS)[]).map((k) => <button key={k} className={layer === k ? 'on' : ''} onClick={() => setLayer(k)}>{k}</button>)}</div>
      </div>
      {h && (
        <div className="sub">
          {h.same_as ? (
            <>
              <p className="glow">Hole {h.label} is played from hole {holes[h.same_as - 1]?.label}'s tee and basket.</p>
              <button onClick={() => edit({ same_as: null })}>Give it its own spots</button>
            </>
          ) : <>
          <p className="glow">Tap the map to place the {mode === 'tee' ? 'tee pad' : 'basket'} for hole {h.label}.</p>
          <div className="row-actions">
            <button className={mode === 'tee' ? 'primary' : ''} onClick={() => setMode('tee')}>Place tee</button>
            <button className={mode === 'basket' ? 'primary' : ''} onClick={() => setMode('basket')}>Place basket</button>
          </div>
          <div className="row-actions">
            <button onClick={() => gps('tee')}>Tee is where I'm standing</button>
            <button onClick={() => gps('basket')}>Basket is where I'm standing</button>
          </div>
          {copyable.length > 0 && (
            <label className="field">Same spots as
              <select value="" onChange={(e) => copyFrom(e.target.value)}>
                <option value="">Another layout's hole…</option>
                {copyable.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
              </select>
            </label>
          )}
          </>}
          <label className="field">Hole label <input value={h.label} maxLength={8} onChange={(e) => edit({ label: e.target.value })} /></label>
          <label className="field">Par <select value={h.par} onChange={(e) => edit({ par: Number(e.target.value) })}>{[2, 3, 4, 5, 6].map((v) => <option key={v}>{v}</option>)}</select></label>
          <p className="muted">{len != null ? `About ${len} ft from tee to basket` : 'Place the tee and the basket to see the distance.'}</p>
          <div className="row-actions">
            <button disabled={sel === 0} onClick={() => move(sel - 1)}>‹ Move earlier</button>
            <button disabled={sel === holes.length - 1} onClick={() => move(sel + 1)}>Move later ›</button>
          </div>
          <button className="danger small" onClick={removeHole}>Delete this hole</button>
        </div>
      )}
      {msg && <p className="warn small">{msg}</p>}
      <button className="primary big" disabled={!name.trim() || holes.some((x) => !x.label.trim())} onClick={save}>{dirty ? 'Save layout' : 'Saved'}</button>
      {id && (
        <div className="row-actions">
          <button onClick={saveCopy}>Save as a copy</button>
          <button className="danger" onClick={del}>Delete layout</button>
        </div>
      )}
      <p className="muted small">Drag a pin to move it. Distances are straight lines from tee to basket.</p>
    </section>
  );
}
