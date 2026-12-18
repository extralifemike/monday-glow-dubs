import { useCallback, useEffect, useState } from 'react';
import { loadLeaderboard, loadRoster, type RosterEntry } from './api';
import { dollars, sortLeaders, type LeaderRow, type LeaderSort } from './logic';
import { Icon } from './Icons';

/** Everyone saved from past rounds. Stays empty (no error shown) if the database update hasn't been run. */
export function useRoster() {
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const reload = useCallback(() => { loadRoster().then(setRoster).catch(() => setRoster([])); }, []);
  useEffect(reload, [reload]);
  return { roster, reload };
}

/** Saved names as chips, narrowed by what's typed. Names already in the round are left out. */
export function RosterChips({ roster, typed, taken, picked, onPick, max = 30 }: {
  roster: RosterEntry[]; typed: string; taken: Set<string>; picked?: string | null; onPick: (r: RosterEntry) => void; max?: number;
}) {
  const t = typed.trim().toLowerCase();
  const list = roster.filter((r) => !taken.has(r.id) && (!t || r.name.toLowerCase().includes(t))).slice(0, max);
  if (!list.length) return null;
  return (
    <div className="chips roster-chips">
      {list.map((r) => <button type="button" key={r.id} className={'chip' + (picked === r.id ? ' on' : '')} onClick={() => onPick(r)}>{r.name}</button>)}
    </div>
  );
}

/** True when the typed name isn't one of the saved names, so joining with it adds a new player. */
export const isNewName = (roster: RosterEntry[], name: string) => !!name.trim() && !roster.some((r) => r.name.toLowerCase() === name.trim().toLowerCase());

const SORTS: [LeaderSort, string][] = [['won', 'Won'], ['net', 'Net'], ['wins', 'Wins'], ['aces', 'Aces']];

const HOME_ROWS = 10;

/**
 * The season leaderboard. `inRound` drops the page title and the home link, for the round's own tab.
 * `home` is the home screen's version: no Won (money won) anywhere, and the top ten until someone asks for everyone.
 */
export function Leaderboard({ inRound = false, home = false }: { inRound?: boolean; home?: boolean }) {
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [err, setErr] = useState('');
  const [by, setBy] = useState<LeaderSort>(home ? 'net' : 'won');
  const [all, setAll] = useState(false);
  useEffect(() => {
    loadLeaderboard().then(setRows).catch((e) => setErr(/leaderboard/i.test(String(e.message)) ? 'The leaderboard needs the database update 004. See the README.' : String(e.message)));
  }, []);
  const sorted = rows ? sortLeaders(rows, by) : [];
  const list = home && !all ? sorted.slice(0, HOME_ROWS) : sorted;
  const sorts = home ? SORTS.filter(([k]) => k !== 'won') : SORTS;
  const won = (r: LeaderRow) => r.prize_cents + r.ace_pot_cents;
  const net = (r: LeaderRow) => won(r) - r.paid_cents;
  const sign = (c: number) => (c > 0 ? '+' : c < 0 ? '−' : '') + dollars(Math.abs(c));
  return (
    <section className="card">
      {!inRound && <h2 className="glow lb-title"><Icon name="leaders" size={24} /> Leaderboard</h2>}
      <div className={home ? 'seg seg3' : 'seg seg4'}>{sorts.map(([k, label]) => <button key={k} className={by === k ? 'on' : ''} onClick={() => setBy(k)}>{label}</button>)}</div>
      {err && <p className="err">{err}</p>}
      {!rows && !err && <p className="muted">Loading…</p>}
      {rows && !list.length && <p className="muted">No finished rounds yet. Rounds count here once the organizer taps Finish.</p>}
      <div className="list">
        {list.map((r, i) => (
          <div key={r.id} className="row leader">
            <span className="rank">{i + 1}</span>
            <span className="who"><b>{r.name}</b>
              <span className="muted small">{r.rounds} {r.rounds === 1 ? 'round' : 'rounds'} · {r.wins} {r.wins === 1 ? 'win' : 'wins'} · {r.aces} {r.aces === 1 ? 'ace' : 'aces'}</span>
            </span>
            <span className="amt"><b className={by === 'net' ? (net(r) >= 0 ? 'glow' : 'neg') : 'glow'}>{by === 'net' ? sign(net(r)) : by === 'wins' ? r.wins : by === 'aces' ? r.aces : dollars(won(r))}</b>
              {!(home && by === 'net') && <span className="muted small">{by === 'net' ? `won ${dollars(won(r))}` : `net ${sign(net(r))}`}</span>}
            </span>
          </div>
        ))}
      </div>
      {sorted.length > list.length && <button className="big" onClick={() => setAll(true)}>Show all {sorted.length}</button>}
      {rows && list.length > 0 && <p className="muted small">{home ? 'Net is prize money and ace pots minus what they put in (entries and ace pot buy-ins).' : 'Won is 1st and 2nd place money plus ace pots. Net is that minus what they put in (entries and ace pot buy-ins).'}</p>}
      {!inRound && !home && <a className="row link" href="#/"><span>Back home</span></a>}
    </section>
  );
}
