import { useEffect, useState } from 'react';
import { cardHoleResult, fmtToPar, holeLength, holeOrder, resolveHole, RESULT_NAME, scoreResult, teamToPar } from './logic';
import type { Ctx } from './RoundView';

type SetScore = (team: string, hole: number, strokes: number | null) => void;
type Pad = { team: string; hole: number; draft?: boolean } | null;
/** Scores tapped on the hole view but not saved yet, by "team:hole". null means the saved score will be cleared. */
type Drafts = Record<string, number | null>;

/** The Score tab: one big hole at a time, or the whole card as a scorecard. */
export function ScoreTab({ ctx, pending, setScore }: { ctx: Ctx; pending: number; setScore: SetScore }) {
  const myTeam = ctx.players.find((p) => p.id === ctx.meId)?.team_id;
  const myCard = ctx.teams.find((t) => t.id === myTeam)?.card_id ?? null;
  const [cardId, setCardId] = useState<string | null>(myCard ?? ctx.cards[0]?.id ?? null);
  const [view, setView] = useState<'hole' | 'card'>('hole');
  const [hole, setHole] = useState<number | null>(null);
  const [pad, setPad] = useState<Pad>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const card = ctx.cards.find((c) => c.id === cardId) ?? ctx.cards[0];
  const pars = ctx.round.pars;
  const order = card ? holeOrder(card.start_hole ?? 1, pars.length) : [];
  const teams = card ? ctx.teams.filter((t) => t.card_id === card.id) : [];
  const ids = teams.map((t) => t.id);
  const got = (t: string, h: number) => ctx.scores.find((s) => s.team_id === t && s.hole === h)?.strokes;
  const firstOpen = order.find((x) => ids.some((t) => got(t, x) == null)) ?? order[order.length - 1];
  const h = hole ?? firstOpen;
  // Stay on this hole until someone moves on: saving a score never changes the hole.
  useEffect(() => { if (hole == null && firstOpen != null) setHole(firstOpen); }, [hole, firstOpen]);
  const open = ctx.round.status === 'open';
  const dk = (t: string, x: number) => `${t}:${x}`;
  const unsaved = (x: number) => ids.some((t) => dk(t, x) in drafts && drafts[dk(t, x)] !== (got(t, x) ?? null));
  const leave = () => !unsaved(h) || confirm(`Hole ${ctx.label(h)} has scores that aren't saved. Leave without saving them?`);
  const dropDrafts = (x: number) => setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.endsWith(':' + x))));
  const goHole = (x: number) => { if (x !== h && !leave()) return; if (x !== h) dropDrafts(h); setHole(x); setView('hole'); };
  const saveHole = () => {
    ids.forEach((t) => { const k = dk(t, h); if (k in drafts && drafts[k] !== (got(t, h) ?? null)) setScore(t, h, drafts[k]); });
    dropDrafts(h);
  };

  if (!ctx.cards.length) return <section className="card"><p className="muted">Scoring opens once the organizer makes cards.</p></section>;
  return (
    <section className="score-tab">
      <div className="score-top">
        {ctx.cards.length > 1 ? (
          <div className="card-chips">
            {ctx.cards.map((c) => (
              <button key={c.id} className={c.id === card?.id ? 'on' : ''} onClick={() => { if (c.id === card?.id || !leave()) return; dropDrafts(h); setCardId(c.id); setHole(null); }}>
                {ctx.cardName(c.id)}{c.id === myCard ? ' ★' : ''}
              </button>
            ))}
          </div>
        ) : <span className="muted small">{card ? ctx.cardName(card.id) : ''}</span>}
        <span className={'sync ' + (pending ? 'wait' : 'ok')} title={pending ? 'Saved on this phone. They send by themselves when there is signal.' : 'All scores sent'}>
          {pending ? `● ${pending} waiting for signal` : '✓ Sent'}
        </span>
      </div>
      {card && !card.start_hole && <p className="warn small">The organizer hasn't picked this card's start hole yet, so holes start at {ctx.label(1)}.</p>}

      <div className="strip">
        {order.map((x) => (
          <button key={x} className={'bar ' + cardHoleResult(ids, ctx.scores, x, pars[x - 1]) + (x === h && view === 'hole' ? ' on' : '')} onClick={() => goHole(x)} aria-label={`Hole ${ctx.label(x)}`}>
            <span>{ctx.label(x)}</span>
          </button>
        ))}
      </div>

      <div className="seg">
        <button className={view === 'hole' ? 'on' : ''} onClick={() => setView('hole')}>Hole</button>
        <button className={view === 'card' ? 'on' : ''} onClick={() => setView('card')}>Scorecard</button>
      </div>

      {view === 'hole'
        ? <HoleView ctx={ctx} h={h} order={order} teams={teams} got={got} open={open} openPad={setPad} goHole={goHole}
            draft={(t) => (dk(t, h) in drafts ? drafts[dk(t, h)] : undefined)} setDraft={(t, v) => setDrafts((d) => ({ ...d, [dk(t, h)]: v }))}
            dirty={unsaved(h)} saveHole={saveHole} />
        : <CardGrid ctx={ctx} order={order} teams={teams} got={got} open={open} openPad={setPad} goHole={goHole} />}

      {!open && <p className="muted small center">This round is finished, so scores are locked.</p>}
      {pad && <NumberPad title={`${ctx.names(teams.find((t) => t.id === pad.team)!)} · hole ${ctx.label(pad.hole)}`} value={pad.draft && dk(pad.team, pad.hole) in drafts ? drafts[dk(pad.team, pad.hole)] ?? undefined : got(pad.team, pad.hole)}
        onPick={(v) => { if (pad.draft) setDrafts((d) => ({ ...d, [dk(pad.team, pad.hole)]: v })); else setScore(pad.team, pad.hole, v); setPad(null); }} onClose={() => setPad(null)} />}
    </section>
  );
}

type ViewProps = { ctx: Ctx; order: number[]; teams: Ctx['teams']; got: (t: string, h: number) => number | undefined; open: boolean; openPad: (p: Pad) => void };

function HoleView({ ctx, h, order, teams, got, open, openPad, goHole, draft, setDraft, dirty, saveHole }: ViewProps & {
  h: number; goHole: (h: number) => void; draft: (t: string) => number | null | undefined; setDraft: (t: string, v: number | null) => void; dirty: boolean; saveHole: () => void;
}) {
  const par = ctx.round.pars[h - 1];
  const feet = holeLength(ctx.round.layout_holes ? resolveHole(ctx.round.layout_holes, h - 1) : undefined);
  const idx = order.indexOf(h);
  const prev = order[idx - 1], next = order[idx + 1];
  return (
    <>
      <div className="hole-hero">
        <div className="kicker">Hole</div>
        <div className="num" key={h}>{ctx.label(h)}</div>
        <div className="meta">Par {par}{feet != null ? ` · ${feet} ft` : ''} · {idx + 1} of {order.length}</div>
      </div>
      {teams.map((t) => {
        const saved = got(t.id, h);
        const d = draft(t.id);
        const v = d === undefined ? saved : d ?? undefined;
        const changed = d !== undefined && d !== (saved ?? null);
        const tot = teamToPar(t.id, ctx.scores, ctx.round.pars);
        const res = v != null ? scoreResult(v, par) : null;
        const set = (n: number) => setDraft(t.id, Math.min(20, Math.max(1, n)));
        return (
          <div key={t.id} className={'team-score' + (res ? ' ' + res : '') + (changed ? ' changed' : '')}>
            <div className="team-line">
              <span className="team-name">{ctx.names(t)}</span>
              <span className={'topar' + (tot.thru ? (tot.toPar < 0 ? ' under' : tot.toPar > 0 ? ' over' : '') : ' none')}>{tot.thru ? fmtToPar(tot.toPar) : '–'}</span>
            </div>
            <div className="stepper">
              <button disabled={!open || v === 1} aria-label="One less" onClick={() => set((v ?? par) - 1)}>−</button>
              <button key={v ?? 'x'} disabled={!open} className={'big-num' + (v == null ? ' ghost' : '')}
                onClick={() => (v == null ? set(par) : openPad({ team: t.id, hole: h, draft: true }))}>
                <b>{v ?? par}</b>
                <small>{res ? RESULT_NAME[res] : 'Tap for par'}</small>
              </button>
              <button disabled={!open || v === 20} aria-label="One more" onClick={() => set((v ?? par) + 1)}>+</button>
            </div>
            {changed && <p className="unsaved">Not saved yet</p>}
            {res === 'ace' && <p className="ace-note">Ace! Let the organizer know so it goes on the ace pot.</p>}
          </div>
        );
      })}
      <div className="hole-nav">
        <button disabled={prev == null} onClick={() => goHole(prev)}>‹ {prev != null ? ctx.label(prev) : ''}</button>
        {dirty
          ? <button className="primary big ready" onClick={saveHole}>Save hole {ctx.label(h)}</button>
          : <button className="primary big" disabled={next == null} onClick={() => { goHole(next); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              {next != null ? `Next hole · ${ctx.label(next)}` : 'Last hole'}
            </button>}
      </div>
    </>
  );
}

function CardGrid({ ctx, order, teams, got, open, openPad, goHole }: ViewProps & { goHole: (h: number) => void }) {
  const pars = ctx.round.pars;
  const parTotal = pars.reduce((a, p) => a + p, 0);
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr><th className="sticky">Hole</th>{order.map((x) => <th key={x}><button onClick={() => goHole(x)}>{ctx.label(x)}</button></th>)}<th>Tot</th></tr>
          <tr className="par-row"><th className="sticky">Par</th>{order.map((x) => <td key={x}>{pars[x - 1]}</td>)}<td>{parTotal}</td></tr>
        </thead>
        <tbody>
          {teams.map((t) => {
            const tot = teamToPar(t.id, ctx.scores, pars);
            return (
              <tr key={t.id}>
                <th className="sticky name">{ctx.names(t)}</th>
                {order.map((x) => {
                  const v = got(t.id, x);
                  return (
                    <td key={x} className={v != null ? scoreResult(v, pars[x - 1]) : 'empty'}>
                      <button disabled={!open} onClick={() => openPad({ team: t.id, hole: x })}>{v ?? '·'}</button>
                    </td>
                  );
                })}
                <td className={'tot' + (tot.toPar < 0 ? ' under' : tot.toPar > 0 ? ' over' : '')}>{tot.thru ? fmtToPar(tot.toPar) : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">Tap a score to change it. Tap a hole number to go to that hole.</p>
    </div>
  );
}

/** A sheet from the bottom with big number keys, for fixing a score or entering a big one. */
function NumberPad({ title, value, onPick, onClose }: { title: string; value?: number; onPick: (v: number | null) => void; onClose: () => void }) {
  const [high, setHigh] = useState((value ?? 0) >= 10);
  const keys = high ? Array.from({ length: 11 }, (_, i) => 10 + i) : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-title">{title}</div>
        <div className="pad">
          {keys.map((n) => <button key={n} className={n === value ? 'on' : ''} onClick={() => onPick(n)}>{n}</button>)}
          <button className="alt" onClick={() => setHigh(!high)}>{high ? '1–9' : '10+'}</button>
        </div>
        <div className="row-actions">
          {value != null && <button className="danger" onClick={() => onPick(null)}>Clear score</button>}
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
