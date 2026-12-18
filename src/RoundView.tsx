import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import QRCode from 'qrcode';
import { api, forget, local, remember, saveLocal, takeRound, type RoundData } from './api';
import { useRound } from './useRound';
import { cardNames, dollars, fmtDay, fmtTime, fmtToPar, money, placeGroups, planCards, randomPairs, roundPayouts, standings, type Player, type Score, type Team } from './logic';
import { ParsEditor, today } from './NewRound';
import { Icon } from './Icons';
import { ScoreTab } from './ScoreTab';
import { Sheet } from './Sheet';
import { useTeamDrag, type Spot } from './useTeamDrag';
import { canFly, flyTeam } from './flyTeam';
import { Leaderboard, RosterChips, isNewName, useRoster } from './Roster';
import { loadLeaderboard } from './api';

type Tab = 'players' | 'teams' | 'score' | 'board' | 'money' | 'leaders';
const TABS: [Tab, string][] = [['players', 'Players'], ['teams', 'Teams'], ['score', 'Score'], ['board', 'Board'], ['money', 'Money'], ['leaders', 'Leaders']];

export type Ctx = RoundData & { scores: Score[]; key: string | null; meId: string | null; run: (f: () => Promise<unknown>) => Promise<void>; names: (t: Team) => string; label: (hole: number) => string; cardName: (cardId: string) => string };

export function RoundView({ code }: { code: string }) {
  const { data, scores, error, pending, refresh, setScore } = useRound(code);
  const [tab, setTab] = useState<Tab>(() => { const t = sessionStorage.getItem('gd.tab.' + code); return TABS.some(([x]) => x === t) ? (t as Tab) : 'players'; });
  const [busyErr, setBusyErr] = useState('');
  const [meId, setMeId] = useState<string | null>(local().me[code] ?? null);
  const key = local().orgKeys[code] ?? null;

  useEffect(() => { if (data) (data.round.status === 'cancelled' ? forget(data.round.code) : remember(data.round)); }, [data?.round.id, data?.round.status]); // eslint-disable-line
  useEffect(() => { sessionStorage.setItem('gd.tab.' + code, tab); window.scrollTo({ top: 0 }); }, [tab, code]);

  if (data === undefined) return <p>{error || 'Loading…'}</p>;
  if (data === null) return <p className="err">No round with code {code}. <a href="#/">Back</a></p>;

  const run = async (f: () => Promise<unknown>) => {
    setBusyErr('');
    try { await f(); await refresh(); } catch (e) { setBusyErr(navigator.onLine ? (e as Error).message : 'No signal. Try again when you have signal.'); }
  };
  const names = (t: Team) => data.players.filter((p) => p.team_id === t.id).map((p) => p.name).join(' & ') || `Team ${t.num}`;
  const label = (hole: number) => data.round.hole_labels?.[hole - 1] ?? String(hole);
  const cardMap = cardNames(data.cards, data.teams, names, label);
  const cardName = (id: string) => cardMap.get(id) ?? 'Card';
  const ctx: Ctx = { ...data, scores, key, meId, run, names, label, cardName };
  const me = data.players.find((p) => p.id === meId);

  return (
    <>
      <div className="round-head">
        <a className="home-link" href="#/">‹ Home</a>
        <div><strong>{data.round.course_name}</strong> <span className="muted">{fmtDay(data.round.round_date, today())}{data.round.start_time ? ` · ${fmtTime(data.round.start_time)}` : ''}</span></div>
        <div className="muted small">Code <strong className="glow">{data.round.code}</strong>{key && <span className="badge ok">Organizer</span>}{data.round.status === 'done' && <span className="badge">Finished</span>}{data.round.status === 'cancelled' && <span className="badge">Cancelled</span>}</div>
      </div>
      {data.round.status === 'cancelled' && (
        <div className="card">
          <p>This round was cancelled. It doesn't show on the home screen or count toward the leaderboard.</p>
          {key && <button onClick={() => run(() => api.updateRound(data.round, key, { status: 'open' }))}>Bring it back</button>}
          <a className="row link" href="#/"><span>Back home</span></a>
        </div>
      )}
      {error && <p className="warn">{error}</p>}
      {busyErr && <p className="err toast" role="alert" onClick={() => setBusyErr('')}>{busyErr} <span className="muted small">(tap to close)</span></p>}
      {!me && meId !== 'watch' && data.round.status === 'open' && <JoinForm code={code} players={data.players} onJoined={(id) => { saveLocal((l) => { l.me[code] = id; }); setMeId(id); if (id !== 'watch') refresh(); }} />}
      <TabHeader tab={tab} setTab={setTab} />
      <div key={tab} className="tab-body" {...swipe(tab, setTab)}>
        {tab === 'players' && <Players ctx={ctx} />}
        {tab === 'teams' && <Teams ctx={ctx} />}
        {tab === 'score' && <ScoreTab ctx={ctx} pending={pending} setScore={setScore} />}
        {tab === 'board' && <Board ctx={ctx} />}
        {tab === 'money' && <MoneyTab ctx={ctx} />}
        {tab === 'leaders' && <Leaderboard inRound />}
      </div>
      <nav className="tabbar">
        {TABS.map(([t, label]) => (
          <button key={t} className={tab === t ? 'on' : ''} aria-label={label} aria-current={tab === t} onClick={() => setTab(t)}>
            <Icon name={t} /><span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

const step = (tab: Tab, by: number) => TABS[(TABS.findIndex(([t]) => t === tab) + by + TABS.length) % TABS.length][0];

/** The current tab's name, glowing, with its neighbours on each side and a dot for each tab. */
function TabHeader({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const name = (t: Tab) => TABS.find(([x]) => x === t)![1];
  return (
    <div className="tab-head">
      <button className="side" onClick={() => setTab(step(tab, -1))}>‹ {name(step(tab, -1))}</button>
      <div className="mid">
        <h2>{name(tab)}</h2>
        <div className="dots">{TABS.map(([t]) => <i key={t} className={t === tab ? 'on' : ''} />)}</div>
      </div>
      <button className="side right" onClick={() => setTab(step(tab, 1))}>{name(step(tab, 1))} ›</button>
    </div>
  );
}

/** A clear sideways swipe on a tab moves to the next or previous one. Swipes on the map, inputs or score buttons don't count. */
function swipe(tab: Tab, setTab: (t: Tab) => void) {
  let x = 0, y = 0, ok = false;
  return {
    onTouchStart: (e: TouchEvent) => {
      const el = e.target as HTMLElement;
      ok = !el.closest('input, select, textarea, .strip, .grid-wrap, .card-chips, .holes, .chips, .sheet-back');
      x = e.touches[0].clientX; y = e.touches[0].clientY;
    },
    onTouchEnd: (e: TouchEvent) => {
      if (!ok) return;
      const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) setTab(step(tab, dx < 0 ? 1 : -1));
    },
  };
}

function JoinForm({ code, players, onJoined }: { code: string; players: Player[]; onJoined: (id: string) => void }) {
  const { roster } = useRoster();
  const [self, setSelf] = useState(local().self ?? null);
  const [name, setName] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [ace, setAce] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const taken = new Set(players.map((p) => p.roster_id).filter((x): x is string => !!x));
  const join = async (n: string, rosterId: string | null) => {
    setBusy(true); setErr('');
    try {
      const p = await api.join(code, n, ace, rosterId);
      if (p.roster_id) saveLocal((l) => { l.self = { id: p.roster_id!, name: p.name }; });
      onJoined(p.id);
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const aceBox = <label className="check"><input type="checkbox" checked={ace} onChange={(e) => setAce(e.target.checked)} /> I'm in the ace pot</label>;
  if (self) {
    return (
      <div className="card join join-me">
        <h2>Join this round</h2>
        {aceBox}
        {err && <p className="err">{err}</p>}
        <button className="primary big" disabled={busy} onClick={() => join(self.name, self.id)}>{busy ? 'Joining…' : `I'm in as ${self.name}`}</button>
        <button type="button" className="link-btn" onClick={() => { saveLocal((l) => { delete l.self; }); setSelf(null); }}>Not {self.name}?</button>
        <button type="button" className="link-btn" onClick={() => onJoined('watch')}>I'm not playing, just watching</button>
      </div>
    );
  }
  const isNew = !pick && isNewName(roster, name);
  return (
    <form className="card join" onSubmit={(e) => { e.preventDefault(); join(name, pick); }}>
      <h2>Join this round</h2>
      <input className="big" value={name} onChange={(e) => { setName(e.target.value); setPick(null); }} placeholder={roster.length ? 'Your name (or tap it below)' : 'Your name'} maxLength={40} autoComplete="given-name" />
      <RosterChips roster={roster} typed={pick ? '' : name} taken={taken} picked={pick} max={pick ? 60 : 30} onPick={(r) => { setPick(r.id); setName(r.name); }} />
      {aceBox}
      {err && <p className="err">{err}</p>}
      <button className="primary big" disabled={busy || !name.trim()}>{busy ? 'Joining…' : isNew && roster.length ? `I'm new: join as ${name.trim()}` : "I'm in"}</button>
      <button type="button" className="link-btn" onClick={() => onJoined('watch')}>I'm not playing, just watching</button>
    </form>
  );
}

function Players({ ctx }: { ctx: Ctx }) {
  const [qr, setQr] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const { roster, reload } = useRoster();
  const taken = new Set(ctx.players.map((p) => p.roster_id).filter((x): x is string => !!x));
  const me = ctx.players.find((p) => p.id === ctx.meId);
  const leave = async () => {
    if (!me) return;
    const partner = ctx.players.find((p) => p.team_id && p.team_id === me.team_id && p.id !== me.id);
    const scored = me.team_id && ctx.scores.some((s) => s.team_id === me.team_id);
    const msg = scored ? (partner ? `Your team has scores. Leave anyway? ${partner.name} keeps the team and its scores.` : 'Your team has scores, and they\'ll be deleted. Leave anyway?') : 'Leave this round?';
    if (!confirm(msg)) return;
    await ctx.run(async () => { await api.leaveRound(me.id); forget(ctx.round.code); location.hash = '#/'; });
  };
  const takeOver = () => ctx.run(async () => {
    const pin = prompt('Admin PIN');
    if (!pin) return;
    await takeRound(ctx.round, pin);
  });
  const add = (n: string, rosterId: string | null) => { setName(''); ctx.run(() => api.join(ctx.round.code, n, true, rosterId)).then(reload); };
  const link = `${location.origin}${location.pathname}#/r/${ctx.round.code}`;
  const orgLink = ctx.key ? `${location.origin}${location.pathname}#/r/${ctx.round.code}/k/${ctx.key}` : '';
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 260 }).then(setQr); }, [link]);
  const share = async () => { try { await navigator.share({ title: 'Glow doubles', url: link }); } catch { await navigator.clipboard?.writeText(link); } };

  return (
    <section className="card">
      <div className="title-row">
        <h2>{ctx.players.length} players</h2>
        {ctx.round.status === 'open' && <button className="small" onClick={() => setShowQr(true)}>QR code</button>}
      </div>
      {showQr && (
        <Sheet title="Join this round" onClose={() => setShowQr(false)}>
          <div className="qr">
            {qr && <img src={qr} alt="QR code to join" />}
            <p>Scan to join, or go to the app and enter <strong className="glow">{ctx.round.code}</strong></p>
          </div>
          <button className="big" onClick={share}>Share join link</button>
          <button className="big" onClick={() => setShowQr(false)}>Close</button>
        </Sheet>
      )}
      <div className="list">
        {ctx.players.map((p) => (
          <div key={p.id}>
            <button className="row" onClick={() => ctx.key && setEdit(edit === p.id ? null : p.id)}>
              <span>{p.name}{p.id === ctx.meId ? ' (you)' : ''}</span>
              <span className="badges">{p.in_ace && <b className="badge">ace pot</b>}{ctx.key && (p.paid ? <b className="badge ok">paid</b> : <b className="badge">not paid</b>)}</span>
            </button>
            {ctx.key && edit === p.id && (
              <div className="sub row-actions">
                <button onClick={() => ctx.run(() => api.updatePlayer(ctx.round.id, ctx.key!, { ...p, paid: !p.paid }))}>{p.paid ? 'Mark not paid' : 'Mark paid'}</button>
                <button onClick={() => ctx.run(() => api.updatePlayer(ctx.round.id, ctx.key!, { ...p, in_ace: !p.in_ace }))}>{p.in_ace ? 'Take out of ace pot' : 'Put in ace pot'}</button>
                <button className="danger" onClick={() => confirm(`Remove ${p.name} from the round?`) && ctx.run(() => api.removePlayer(ctx.round.id, ctx.key!, p.id))}>Remove</button>
              </div>
            )}
          </div>
        ))}
      </div>
      {ctx.key && ctx.round.status === 'open' && (
        <div className="sub">
          <h3>Add a player without a phone</h3>
          <form className="inline" onSubmit={(e) => { e.preventDefault(); add(name, null); }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={roster.length ? 'Type a name, or tap one below' : 'Name'} maxLength={40} />
            <button disabled={!name.trim()}>Add</button>
          </form>
          <RosterChips roster={roster} typed={name} taken={taken} max={40} onPick={(r) => add(r.name, r.id)} />
          <p className="muted small">Tap a saved name to add them (in the ace pot; tap them above to change).</p>
        </div>
      )}
      {me && ctx.round.status === 'open' && (
        <button className="danger" onClick={leave}>Leave this round</button>
      )}
      {ctx.key && <SavedNames ctx={ctx} roster={roster} reload={reload} />}
      {!ctx.key && <button className="link-btn small" onClick={takeOver}>Admin: take over this round</button>}
      {ctx.key && (
        <details className="sub">
          <summary>Organizer link (open it on another phone to run the round from there)</summary>
          <p className="small break">{orgLink}</p>
          <button onClick={() => navigator.clipboard?.writeText(orgLink)}>Copy organizer link</button>
        </details>
      )}
      {ctx.key && ctx.round.status !== 'cancelled' && <div className="sub"><CancelRound ctx={ctx} /></div>}
    </section>
  );
}

/** Organizer only: cancels the round and goes back to the home screen. */
function CancelRound({ ctx }: { ctx: Ctx }) {
  const { round, key } = ctx;
  if (!key || round.status === 'cancelled') return null;
  const cancel = () => confirm('Cancel this round? It drops off everyone\'s home screen and won\'t count toward the leaderboard. You can bring it back from the round\'s page.')
    && ctx.run(async () => { await api.cancelRound(round.id, key); forget(round.code); location.hash = '#/'; });
  return <button className="danger" onClick={cancel}>Cancel round</button>;
}

function Teams({ ctx }: { ctx: Ctx }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [flying, setFlying] = useState<string[]>([]);
  const box = useRef<HTMLElement>(null);
  const free = ctx.players.filter((p) => !p.team_id);
  const org = ctx.key && ctx.round.status === 'open';
  const add = (groups: string[][]) => ctx.run(() => api.addTeams(ctx.round.id, ctx.key!, groups));
  const tap = (id: string) => {
    if (!org) return;
    if (!picked) return setPicked(id);
    if (picked === id) return setPicked(null);
    setPicked(null);
    makeTeam([picked, id]);
  };
  /** Saves the team, while its names slide together and drop to the team's row. */
  const makeTeam = async (ids: string[]) => {
    const all = (sel: string) => Array.from(box.current?.querySelectorAll<HTMLElement>(sel) ?? []);
    const chips = ids.map((id) => all('[data-chip]').find((el) => el.dataset.chip === id)).filter((el): el is HTMLElement => !!el);
    const saved = (async () => {
      let ok = false;
      await ctx.run(async () => { await api.addTeams(ctx.round.id, ctx.key!, [ids]); ok = true; });
      return ok;
    })();
    if (!canFly() || chips.length !== ids.length) return;
    setFlying((f) => [...f, ...ids]);
    try { await flyTeam(chips, saved, () => all('[data-team-players]').find((el) => el.dataset.teamPlayers!.split(' ').includes(ids[0])) ?? null); }
    finally { setFlying((f) => f.filter((id) => !ids.includes(id))); }
  };
  return (
    <section className="card" ref={box}>
      {org && <p className="muted small">Tap the two players who flipped together. The team is saved right away.</p>}
      {free.length > 0 && (
        <>
          <h3>Not on a team yet ({free.length})</h3>
          <div className="chips">{free.map((p) => <button key={p.id} data-chip={p.id} className={'chip' + (picked === p.id ? ' on' : '') + (flying.includes(p.id) ? ' in-flight' : '')} disabled={flying.includes(p.id)} onClick={() => tap(p.id)}>{p.name}</button>)}</div>
          {org && picked && <button onClick={() => { const id = picked; setPicked(null); makeTeam([id]); }}>Make {ctx.players.find((p) => p.id === picked)?.name} a team of one</button>}
          {org && free.length > 1 && !picked && !flying.length && (
            <button onClick={() => confirm(`Randomly pair the ${free.length} players left?`) && add(randomPairs(free.map((p) => p.id)))}>Random draw for everyone left</button>
          )}
        </>
      )}
      <Cards ctx={ctx} flying={flying} />
    </section>
  );
}

function Cards({ ctx, flying }: { ctx: Ctx; flying: string[] }) {
  const [per, setPer] = useState(2);
  const holes = ctx.round.pars.length;
  const org = ctx.key && ctx.round.status === 'open';
  const current = ctx.cards.map((c) => ({ start_hole: c.start_hole, team_ids: ctx.teams.filter((t) => t.card_id === c.id).map((t) => t.id) }));
  const save = (plan: { start_hole: number | null; team_ids: string[] }[]) => ctx.run(() => api.setCards(ctx.round.id, ctx.key!, plan.filter((c) => c.team_ids.length)));
  const make = (shuffle: boolean) => {
    if (ctx.cards.length && !confirm('Replace the current cards?')) return;
    save(planCards(ctx.teams.map((t) => t.id), per, shuffle ? Math.random : undefined));
  };
  // A dropped team shows on its new card right away. Saving makes new card ids, so this stops applying once the saved cards arrive.
  const cardIds = ctx.cards.map((c) => c.id).join();
  const [moved, setMoved] = useState<{ team: string; to: Spot; cardIds: string } | null>(null);
  const move = moved && moved.cardIds === cardIds ? moved : null;
  const spotOf = (t: Team): Spot | null => {
    if (move?.team === t.id) return move.to;
    const i = ctx.cards.findIndex((c) => c.id === t.card_id);
    return i < 0 ? null : i;
  };
  const moveTeam = async (teamId: string, to: Spot) => {
    const team = ctx.teams.find((t) => t.id === teamId);
    if (moved || !team || spotOf(team) === to) return;
    const plan = current.map((c) => ({ ...c, team_ids: c.team_ids.filter((id) => id !== teamId) }));
    if (to === 'new') plan.push({ start_hole: null, team_ids: [teamId] });
    else plan[to].team_ids.push(teamId);
    setMoved({ team: teamId, to, cardIds });
    try { await save(plan); } finally { setMoved(null); }
  };
  const { drag, handle } = useTeamDrag(moveTeam);
  const line = (t: Team) => <TeamLine key={t.id} ctx={ctx} team={t} flying={flying} org={!!org} handle={handle(t.id)} dragging={drag?.id === t.id} onStep={(by) => {
    const at = spotOf(t), n = ctx.cards.length;
    const to = at === 'new' ? n : at === null ? (by > 0 ? 0 : n) : at + by;
    if (to >= 0) moveTeam(t.id, to >= n ? 'new' : to);
  }} />;
  const onSpot = (spot: Spot | null) => ctx.teams.filter((t) => spotOf(t) === spot);
  const dropCls = (spot: Spot) => (drag ? (drag.over === spot ? ' drop over' : ' drop') : '');
  const noCard = onSpot(null);

  if (!ctx.teams.length) return <p className="muted">No teams yet.</p>;
  return (
    <>
      <h3>{ctx.teams.length} {ctx.teams.length === 1 ? 'team' : 'teams'}{ctx.cards.length ? ` on ${ctx.cards.length} ${ctx.cards.length === 1 ? 'card' : 'cards'}` : ''}</h3>
      {org && (
        <div className="sub">
          <label className="field">Teams per card
            <select value={per} onChange={(e) => setPer(Number(e.target.value))}>{[2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select>
          </label>
          <div className="row-actions">
            <button className="primary" disabled={!ctx.teams.length} onClick={() => make(false)}>Make cards</button>
            <button disabled={!ctx.teams.length} onClick={() => make(true)}>Make shuffled cards</button>
          </div>
          <p className="muted small">Pick each card's start hole below. Drag a team by its ⠿ handle to move it to another card.</p>
        </div>
      )}
      {ctx.cards.map((c, i) => (
        <div key={c.id} className={'cardbox' + dropCls(i)} data-spot={i}>
          <div className="row">
            <b>{ctx.cardName(c.id)}</b>
            {org ? (
              <label>Start hole <select value={c.start_hole ?? ''} onChange={(e) => save(current.map((x, j) => (j === i ? { ...x, start_hole: e.target.value ? Number(e.target.value) : null } : x)))}>
                <option value="">Pick</option>
                {Array.from({ length: holes }, (_, h) => <option key={h} value={h + 1}>{ctx.label(h + 1)}</option>)}
              </select></label>
            ) : <span>Start hole <b className="glow">{c.start_hole ? ctx.label(c.start_hole) : 'not set yet'}</b></span>}
          </div>
          {onSpot(i).map(line)}
        </div>
      ))}
      {noCard.length > 0 && (
        <div className="cardbox"><b>{ctx.cards.length ? 'Not on a card' : 'No cards yet'}</b>{noCard.map(line)}</div>
      )}
      {org && (drag || move?.to === 'new') && (
        <div className={'cardbox new-card' + dropCls('new')} data-spot="new"><b>New card</b>{onSpot('new').map(line)}</div>
      )}
    </>
  );
}

function TeamLine({ ctx, team, flying, org, handle, dragging, onStep }: { ctx: Ctx; team: Team; flying: string[]; org: boolean; handle: ReturnType<ReturnType<typeof useTeamDrag>['handle']>; dragging: boolean; onStep: (by: 1 | -1) => void }) {
  const ids = ctx.players.filter((p) => p.team_id === team.id).map((p) => p.id);
  const inFlight = ids.some((id) => flying.includes(id));
  const was = useRef(inFlight);
  const landed = was.current && !inFlight;
  useEffect(() => { if (inFlight) was.current = true; }, [inFlight]);
  return (
    <div className={'row team-line' + (inFlight ? ' in-flight' : landed ? ' landed' : '') + (dragging ? ' lifted' : '')} data-team-row data-team-players={ids.join(' ')}>
      {org && (
        <button className="grip" aria-label={`Move team ${team.num}. Drag it to a card, or use the up and down arrow keys.`} {...handle}
          onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onStep(e.key === 'ArrowUp' ? -1 : 1); } }}>⠿</button>
      )}
      <span className="who">{team.num}. {ctx.names(team)}</span>
      {org && (
        <span className="team-acts">
          <button className="small danger" onClick={() => confirm(ctx.scores.some((s) => s.team_id === team.id) ? `Team ${team.num} has scores. Break it up and delete them?` : `Break up team ${team.num}?`) && ctx.run(() => api.breakTeam(ctx.round.id, ctx.key!, team.id))}>Split</button>
        </span>
      )}
    </div>
  );
}


function Board({ ctx }: { ctx: Ctx }) {
  const rows = useMemo(() => standings(ctx.teams, ctx.scores, ctx.round.pars), [ctx.teams, ctx.scores, ctx.round.pars]);
  const myTeam = ctx.players.find((p) => p.id === ctx.meId)?.team_id;
  const [open, setOpen] = useState<string | null>(null);
  if (!ctx.teams.length) return <section className="card"><p className="muted">No teams yet.</p></section>;
  return (
    <section className="card">
      <div className="board">
        <div className="board-row head"><span>#</span><span>Team</span><span>Score</span><span>Thru</span></div>
        {rows.map((r) => {
          const t = ctx.teams.find((x) => x.id === r.teamId)!;
          return (
            <div key={r.teamId}>
              <button className={'board-row' + (r.teamId === myTeam ? ' mine' : '') + (r.thru && String(r.pos).replace('T', '') === '1' ? ' leader' : '')} onClick={() => setOpen(open === r.teamId ? null : r.teamId)}>
                <span>{r.pos}</span><span>{ctx.names(t)}</span><span className="glow">{r.thru ? fmtToPar(r.toPar) : '–'}</span><span>{r.thru}</span>
              </button>
              {open === r.teamId && (
                <div className="holes small">{ctx.round.pars.map((_, i) => {
                  const s = ctx.scores.find((x) => x.team_id === r.teamId && x.hole === i + 1);
                  return <span key={i} className="hole-cell"><i>{ctx.label(i + 1)}</i>{s?.strokes ?? '·'}</span>;
                })} <span className="muted">Total {r.strokes}</span></div>
              )}
            </div>
          );
        })}
      </div>
      <p className="muted small">Score is against par for the holes each team has played. Tap a team for its holes.</p>
    </section>
  );
}

function MoneyTab({ ctx }: { ctx: Ctx }) {
  const r = ctx.round;
  const rows = standings(ctx.teams, ctx.scores, r.pars);
  const teamOf = (pos: number) => rows.filter((x) => x.thru > 0)[pos];
  const second = teamOf(1);
  const secondSize = second ? ctx.players.filter((p) => p.team_id === second.teamId).length || 2 : 2;
  const m = money(r, ctx.players, secondSize);
  const name = (row?: { teamId: string }) => (row ? ctx.names(ctx.teams.find((t) => t.id === row.teamId)!) : '');
  const tiedFirst = rows.filter((x) => x.thru > 0 && x.pos === rows[0]?.pos).length > 1;
  const live = r.status === 'open' ? ' (if it ended now)' : '';
  const org = ctx.key;
  const [acePlayer, setAcePlayer] = useState('');
  const [aceHole, setAceHole] = useState('');
  const [pars, setPars] = useState(r.pars);
  const [carry, setCarry] = useState(String(r.ace_carry_in_cents / 100));
  const [finishing, setFinishing] = useState(false);
  const [day, setDay] = useState(r.round_date);
  const [time, setTime] = useState((r.start_time ?? '').slice(0, 5));
  useEffect(() => { setDay(r.round_date); setTime((r.start_time ?? '').slice(0, 5)); }, [r.round_date, r.start_time]);
  useEffect(() => { setPars(r.pars); setCarry(String(r.ace_carry_in_cents / 100)); }, [r.pars, r.ace_carry_in_cents]);
  const upd = (change: Parameters<typeof api.updateRound>[2]) => ctx.run(() => api.updateRound(r, org!, change));

  return (
    <section className="card">
      <h2>Entry pot {dollars(m.entryPot)}</h2>
      <p className="muted">{m.players} players × {dollars(r.entry_cents)}{org ? ` · ${m.paid} marked paid` : ''}</p>
      <div className="list">
        <div className="row"><span>1st{live}: {name(teamOf(0))}{tiedFirst ? ' (tied, your call)' : ''}</span><b>{dollars(m.first)}</b></div>
        {r.second_back && <div className="row"><span>2nd gets entries back{live}: {name(second)}</span><b>{dollars(m.second)}</b></div>}
      </div>
      {org && r.status === 'open' && (
        <label className="check"><input type="checkbox" checked={r.second_back} onChange={(e) => upd({ second_back: e.target.checked })} /> 2nd place gets their entries back</label>
      )}

      {r.status === 'done' && <PaidOut ctx={ctx} />}

      <h2>Ace pot {dollars(m.acePot)}</h2>
      <p className="muted">{m.aceIn} in × {dollars(r.ace_cents)} + {dollars(r.ace_carry_in_cents)} carried in</p>
      {ctx.aces.length ? (
        <div className="list">
          {ctx.aces.map((a) => (
            <div key={a.id} className="row"><span>Ace: {ctx.players.find((p) => p.id === a.player_id)?.name} on hole {ctx.label(a.hole)}</span>
              {org && <button className="small danger" onClick={() => confirm('Remove this ace?') && ctx.run(() => api.removeAce(r.id, org, a.id))}>Remove</button>}
            </div>
          ))}
          {ctx.aces.length > 1 && <p className="muted small">More than one ace: the pot is split evenly between the aces by players in the ace pot.</p>}
        </div>
      ) : <p className="muted small">No aces yet. If nobody aces, the whole pot carries over to the next round.</p>}

      {org && (
        <>
          <div className="sub">
            <h3>Record an ace</h3>
            <select value={acePlayer} onChange={(e) => setAcePlayer(e.target.value)}><option value="">Who?</option>{ctx.players.map((p) => <option key={p.id} value={p.id}>{p.name}{p.in_ace ? '' : ' (not in ace pot)'}</option>)}</select>
            <select value={aceHole} onChange={(e) => setAceHole(e.target.value)}><option value="">Hole</option>{r.pars.map((_, i) => <option key={i} value={i + 1}>{ctx.label(i + 1)}</option>)}</select>
            <button disabled={!acePlayer || !aceHole} onClick={() => { ctx.run(() => api.addAce(r.id, org, acePlayer, Number(aceHole))); setAcePlayer(''); setAceHole(''); }}>Save ace</button>
          </div>
          <details className="sub">
            <summary>Round settings</summary>
            {r.status === 'open' && (
              <>
                <label className="field">Date <input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
                <label className="field">Start time <input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
                <button disabled={!day} onClick={() => ctx.run(() => api.setRoundTime(r.id, org, day, time || null))}>Save date and time</button>
              </>
            )}
            <label className="field">Ace pot carried in $ <input inputMode="decimal" value={carry} onChange={(e) => setCarry(e.target.value)} /></label>
            <button disabled={!(Number(carry) >= 0) || carry.trim() === ''} onClick={() => upd({ ace_carry_in_cents: Math.round(Number(carry) * 100) })}>Save carry-in</button>
            <h3>Pars</h3>
            <ParsEditor pars={pars} onChange={setPars} />
            <button onClick={() => upd({ pars })}>Save pars</button>
          </details>
          {r.status === 'open' && (finishing ? <FinishPanel ctx={ctx} onClose={() => setFinishing(false)} /> : <button className="big" onClick={() => setFinishing(true)}>Finish round</button>)}
          {r.status === 'done' && <button onClick={() => confirm('Reopen the round? Its payouts come off the leaderboard until you finish it again.') && upd({ status: 'open' })}>Reopen round</button>}
          <CancelRound ctx={ctx} />
        </>
      )}
    </section>
  );
}

const KIND: Record<string, string> = { first: '1st', second: '2nd, entries back', ace: 'ace pot' };

function PayoutList({ ctx, payouts }: { ctx: Ctx; payouts: { player_id: string; kind: string; cents: number }[] }) {
  return (
    <div className="list payouts">
      {payouts.map((p, i) => (
        <div key={i} className="row"><span>{ctx.players.find((x) => x.id === p.player_id)?.name ?? 'Removed player'} <span className="muted small">· {KIND[p.kind]}</span></span><b>{dollars(p.cents)}</b></div>
      ))}
    </div>
  );
}

function PaidOut({ ctx }: { ctx: Ctx }) {
  if (!ctx.payouts.length) return <p className="muted small">No payouts were recorded for this round.</p>;
  return (<><h2>Paid out</h2><PayoutList ctx={ctx} payouts={ctx.payouts} /></>);
}

/** Organizer settles 1st (and 2nd) and records who won what. Ties are the organizer's call: pick a team or split it. */
function FinishPanel({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const r = ctx.round;
  const g = placeGroups(standings(ctx.teams, ctx.scores, r.pars));
  const [firstPick, setFirstPick] = useState(g.first.length === 1 ? g.first[0] : '');
  const [secondPick, setSecondPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const finish = async () => {
    setBusy(true); setErr('');
    try { await api.finishRound(r.id, ctx.key!, payouts); onClose(); await ctx.run(async () => undefined); }
    catch (e) { setErr(navigator.onLine ? (e as Error).message : 'No signal. Try again when you have signal.'); }
    finally { setBusy(false); }
  };
  const firstTeams = firstPick === 'split' ? g.first : firstPick ? [firstPick] : [];
  const secondPool = firstPick && firstPick !== 'split' && g.first.length > 1 ? g.first.filter((t) => t !== firstPick) : g.second;
  const secondNeeded = r.second_back && firstTeams.length > 0 && secondPool.length > 0;
  const secondTeams = !secondNeeded ? [] : secondPool.length === 1 ? secondPool : secondPick === 'split' ? secondPool : secondPool.includes(secondPick) ? [secondPick] : [];
  const ready = (g.first.length <= 1 || firstTeams.length > 0) && (!secondNeeded || secondTeams.length > 0);
  const payouts = ready ? roundPayouts(r, ctx.players, ctx.aces, firstTeams, secondTeams) : [];
  const aceRolls = ready && !payouts.some((p) => p.kind === 'ace');
  const teamName = (id: string) => ctx.names(ctx.teams.find((t) => t.id === id)!);
  const picker = (pool: string[], value: string, set: (v: string) => void) => (
    <div className="chips">
      {pool.map((t) => <button key={t} type="button" className={'chip' + (value === t ? ' on' : '')} onClick={() => set(t)}>{teamName(t)}</button>)}
      <button type="button" className={'chip' + (value === 'split' ? ' on' : '')} onClick={() => set('split')}>Split it</button>
    </div>
  );
  return (
    <div className="sub">
      <h3>Finish the round</h3>
      {!g.first.length && <p className="muted small">No scores yet, so no one gets the entry pot.</p>}
      {g.first.length > 1 && (<><p>Tied for 1st. Who won the playoff?</p>{picker(g.first, firstPick, (v) => { setFirstPick(v); setSecondPick(''); })}</>)}
      {secondNeeded && secondPool.length > 1 && (<><p>Tied for 2nd. Who gets their entries back?</p>{picker(secondPool, secondPick, setSecondPick)}</>)}
      {ready && (
        <>
          {payouts.length ? <PayoutList ctx={ctx} payouts={payouts} /> : <p className="muted small">Nobody gets paid.</p>}
          {aceRolls && <p className="muted small">No ace by anyone in the ace pot, so {dollars(money(r, ctx.players).acePot)} carries over to the next round.</p>}
          <p className="muted small">Scores lock, no one else can join, and this goes on the leaderboard.</p>
          {err && <p className="err">{err}</p>}
          <button className="primary big" disabled={busy} onClick={finish}>{busy ? 'Saving…' : 'Finish and pay out'}</button>
        </>
      )}
      <button type="button" className="link-btn" onClick={onClose}>Not yet</button>
    </div>
  );
}

/** Organizer clears out test names. Names with finished rounds stay, because they're on the leaderboard. */
function SavedNames({ ctx, roster, reload }: { ctx: Ctx; roster: { id: string; name: string }[]; reload: () => void }) {
  const [rounds, setRounds] = useState<Map<string, number> | null>(null);
  const load = () => loadLeaderboard().then((rows) => setRounds(new Map(rows.map((r) => [r.id, r.rounds])))).catch(() => setRounds(new Map()));
  if (!roster.length) return null;
  return (
    <details className="sub" onToggle={(e) => (e.target as HTMLDetailsElement).open && !rounds && load()}>
      <summary>Saved names ({roster.length})</summary>
      <p className="muted small">Remove test names here. Anyone with a finished round stays, since they're on the leaderboard.</p>
      <div className="list">
        {roster.map((r) => {
          const n = rounds?.get(r.id) ?? 0;
          return (
            <div key={r.id} className="row">
              <span>{r.name}{n ? <span className="muted small"> · {n} {n === 1 ? 'round' : 'rounds'}</span> : null}</span>
              {rounds && !n && <button className="small danger" onClick={() => confirm(`Remove ${r.name} from the saved names?`) && ctx.run(() => api.removeRoster(ctx.round.id, ctx.key!, r.id)).then(() => { reload(); load(); })}>Remove</button>}
            </div>
          );
        })}
      </div>
    </details>
  );
}
