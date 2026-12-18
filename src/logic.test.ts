import { describe, it, expect } from 'vitest';
import { randomPairs, cardSizes, planCards, holeOrder, standings, money, aceRollover, fmtToPar, distanceFeet, holeLength, blankLayoutHoles, playTwice, resolveHole, moveHole, scoreResult, teamToPar, cardHoleResult, cardNames, placeGroups, splitCents, roundPayouts, sortLeaders, upcomingRounds, fmtTime, fmtDay, addDays, Ace, LeaderRow, Round, Team, Score, Player } from './logic';
import { ScoreQueue, PendingScore } from './queue';

const seq = (vals: number[]) => { let i = 0; return () => vals[i++ % vals.length]; };

describe('teams', () => {
  it('pairs everyone, odd one alone', () => {
    const pairs = randomPairs(['a', 'b', 'c', 'd', 'e'], seq([0.3, 0.7, 0.1, 0.9]));
    expect(pairs.map((p) => p.length)).toEqual([2, 2, 1]);
    expect(pairs.flat().sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('cards', () => {
  it('never leaves a team alone', () => {
    expect(cardSizes(4, 2)).toEqual([2, 2]);
    expect(cardSizes(5, 2)).toEqual([3, 2]);
    expect(cardSizes(7, 3)).toEqual([3, 2, 2]);
    expect(cardSizes(1, 2)).toEqual([1]);
    expect(cardSizes(0, 2)).toEqual([]);
  });
  it('plans cards in team order with no start hole yet', () => {
    expect(planCards(['t1', 't2', 't3', 't4'], 2)).toEqual([
      { start_hole: null, team_ids: ['t1', 't2'] },
      { start_hole: null, team_ids: ['t3', 't4'] },
    ]);
  });
  it('wraps hole order', () => {
    expect(holeOrder(8, 9)).toEqual([8, 9, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('leaderboard', () => {
  const teams: Team[] = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, event_id: 'e', num: n, card_id: null }));
  const s = (t: string, hole: number, strokes: number): Score => ({ team_id: t, hole, strokes, updated_at: '' });
  it('ranks by score to par, with ties', () => {
    const pars = [3, 3, 4];
    const rows = standings(teams, [s('t1', 1, 3), s('t1', 2, 2), s('t2', 3, 3), s('t3', 1, 4)], pars);
    expect(rows.map((r) => [r.num, r.pos, fmtToPar(r.toPar), r.thru])).toEqual([
      [1, 'T1', '-1', 2], [2, 'T1', '-1', 1], [3, '3', '+1', 1], [4, '–', 'E', 0],
    ]);
  });
});

describe('money', () => {
  const p = (in_ace: boolean, paid: boolean) => ({ in_ace, paid } as Player);
  const four = [p(true, true), p(true, false), p(false, true), p(false, false)];
  it('1st takes all by default', () => {
    const round = { entry_cents: 500, ace_cents: 100, ace_carry_in_cents: 1200, second_back: false } as Round;
    expect(money(round, four)).toMatchObject({ entryPot: 2000, first: 2000, second: 0, acePot: 1400, aceIn: 2, paid: 2 });
  });
  it('2nd gets their entries back when switched on', () => {
    const round = { entry_cents: 500, ace_cents: 100, ace_carry_in_cents: 0, second_back: true } as Round;
    expect(money(round, four)).toMatchObject({ first: 1000, second: 1000 });
    expect(money(round, four, 1)).toMatchObject({ first: 1500, second: 500 });
  });
  it('ace pot rolls over only when nobody aced', () => {
    const round = { entry_cents: 500, ace_cents: 100, ace_carry_in_cents: 300, second_back: false } as Round;
    expect(aceRollover(round, four, 0)).toBe(500);
    expect(aceRollover(round, four, 1)).toBe(0);
  });
});

describe('offline queue', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('keeps scores while offline and sends them later', async () => {
    let online = false; const sent: PendingScore[] = [];
    const q = new ScoreQueue(mem(), async (p) => { if (!online) throw new Error('Failed to fetch'); sent.push(p); });
    q.add({ team_id: 't1', hole: 1, strokes: 3, at: '1' });
    q.add({ team_id: 't1', hole: 1, strokes: 2, at: '2' });
    q.add({ team_id: 't1', hole: 2, strokes: 3, at: '3' });
    expect(await q.flush()).toBe(2);
    online = true;
    expect(await q.flush()).toBe(0);
    expect(sent.map((p) => p.strokes)).toEqual([2, 3]);
  });
  it('drops scores the server will never take', async () => {
    const q = new ScoreQueue(mem(), async () => { throw new Error('This round is finished'); });
    q.add({ team_id: 't1', hole: 1, strokes: 3, at: '1' });
    expect(await q.flush()).toBe(0);
  });
});

describe('layouts', () => {
  it('measures tee to basket in feet', () => {
    // 0.001 degrees of latitude is about 364.6 ft
    expect(Math.round(distanceFeet([35.98, -83.99], [35.981, -83.99]))).toBe(365);
    expect(holeLength({ label: '1', par: 3, tee: [35.98, -83.99], basket: null })).toBeNull();
  });
  it('starts a layout from the course', () => {
    expect(blankLayoutHoles(3, [3, 4, 3])).toEqual([
      { label: '1', par: 3, tee: null, basket: null }, { label: '2', par: 4, tee: null, basket: null }, { label: '3', par: 3, tee: null, basket: null },
    ]);
  });
});

describe('play a layout twice', () => {
  it('repeats holes with the same tee and basket', () => {
    const one = [{ label: '1', par: 3, tee: [35.98, -83.99] as [number, number], basket: [35.981, -83.99] as [number, number] }, { label: '2', par: 4, tee: null, basket: null }];
    const two = playTwice(one);
    expect(two.map((h) => [h.label, h.par, h.same_as ?? null])).toEqual([['1', 3, null], ['2', 4, null], ['3', 3, 1], ['4', 4, 2]]);
    expect(holeLength(resolveHole(two, 2))).toBe(365);
  });
  it('moves a hole, renumbers plain labels and keeps spots', () => {
    const A: [number, number] = [35.9, -84.0], B: [number, number] = [35.901, -84.0];
    const two = playTwice([{ label: '1', par: 3, tee: A, basket: B }, { label: '2', par: 4, tee: null, basket: null }]);
    const moved = moveHole(two, 2, 0); // the repeat of hole 1 goes first
    expect(moved.map((h) => [h.label, h.same_as ?? null])).toEqual([['1', null], ['2', null], ['3', null], ['4', 3]]);
    expect(moved[0].tee).toEqual(A); // it took its own copy of hole 1's spots
    expect(moveHole(two, 0, 1).map((h) => h.label)).toEqual(['1', '2', '3', '4']);
    expect(moveHole([{ label: '4A', par: 3, tee: null, basket: null }, { label: '5', par: 3, tee: null, basket: null }], 0, 1).map((h) => h.label)).toEqual(['5', '4A']);
  });
});


describe('score tab helpers', () => {
  const sc = (team_id: string, hole: number, strokes: number) => ({ team_id, hole, strokes, updated_at: '' });
  it('names each result', () => {
    expect([1, 2, 3, 4, 5, 7].map((s) => scoreResult(s, 4))).toEqual(['ace', 'eagle', 'birdie', 'par', 'bogey', 'double']);
    expect(scoreResult(1, 2)).toBe('ace');
  });
  it('totals one team against par', () => {
    const scores = [sc('a', 1, 2), sc('a', 2, 4), sc('b', 1, 3), sc('a', 9, 3)];
    expect(teamToPar('a', scores, [3, 3])).toEqual({ strokes: 6, thru: 2, toPar: 0 }); // hole 9 is outside a 2-hole round
    expect(teamToPar('c', scores, [3, 3])).toEqual({ strokes: 0, thru: 0, toPar: 0 });
  });
  it('rates a hole for the whole card', () => {
    expect(cardHoleResult(['a', 'b'], [], 1, 3)).toBe('none');
    expect(cardHoleResult(['a', 'b'], [sc('a', 1, 2)], 1, 3)).toBe('partial');
    expect(cardHoleResult(['a', 'b'], [sc('a', 1, 2), sc('b', 1, 4)], 1, 3)).toBe('par');
    expect(cardHoleResult(['a', 'b'], [sc('a', 1, 2), sc('b', 1, 3)], 1, 3)).toBe('under');
    expect(cardHoleResult(['a', 'b'], [sc('a', 1, 4), sc('b', 1, 3)], 1, 3)).toBe('over');
  });
});

describe('card names', () => {
  it('names cards by start hole, with A and B for a shared hole', () => {
    const cards = [{ id: 'c1', event_id: 'e', num: 1, start_hole: 3 }, { id: 'c2', event_id: 'e', num: 2, start_hole: 3 }, { id: 'c3', event_id: 'e', num: 3, start_hole: 5 }, { id: 'c4', event_id: 'e', num: 4, start_hole: null }];
    const teams = [{ id: 't1', event_id: 'e', num: 1, card_id: 'c4' }] as Team[];
    const n = cardNames(cards, teams, () => 'Mike & Josh', (h) => (h === 5 ? '5A' : String(h)));
    expect([...n.values()]).toEqual(['Hole 3A', 'Hole 3B', 'Hole 5A', 'Card with Mike & Josh']);
  });
});

describe('payouts', () => {
  const pl = (id: string, team: string, in_ace: boolean) => ({ id, event_id: 'e', name: id, in_ace, paid: true, team_id: team, created_at: '' }) as Player;
  const players = [pl('a', 't1', true), pl('b', 't1', false), pl('c', 't2', true), pl('d', 't2', true), pl('e', 't3', false), pl('f', 't3', false)];
  const round = { entry_cents: 500, ace_cents: 100, ace_carry_in_cents: 300, second_back: false } as Round;
  const sum = (ps: { cents: number }[]) => ps.reduce((a, p) => a + p.cents, 0);

  it('splits cents with nothing lost', () => {
    expect(splitCents(1000, 3)).toEqual([334, 333, 333]);
    expect(splitCents(5, 0)).toEqual([]);
  });

  it('finds 1st and 2nd with ties', () => {
    const s = (teamId: string, toPar: number, thru = 9) => ({ teamId, num: 0, strokes: 0, toPar, thru, pos: '' });
    expect(placeGroups([s('t1', -4), s('t2', -4), s('t3', -2), s('t4', 0, 0)])).toEqual({ first: ['t1', 't2'], second: ['t3'] });
    expect(placeGroups([])).toEqual({ first: [], second: [] });
  });

  it('pays the whole entry pot to the winners, half each', () => {
    const out = roundPayouts(round, players, [], ['t1'], ['t2']);
    expect(out).toEqual([{ player_id: 'a', kind: 'first', cents: 1500 }, { player_id: 'b', kind: 'first', cents: 1500 }]);
  });

  it('gives 2nd their entries back when switched on', () => {
    const out = roundPayouts({ ...round, second_back: true }, players, [], ['t1'], ['t2']);
    expect(out.filter((p) => p.kind === 'first').map((p) => p.cents)).toEqual([1000, 1000]);
    expect(out.filter((p) => p.kind === 'second').map((p) => p.cents)).toEqual([500, 500]);
    expect(sum(out)).toBe(3000);
  });

  it('splits a tie for 1st across both teams', () => {
    const out = roundPayouts(round, players, [], ['t1', 't2'], []);
    expect(out.map((p) => p.cents)).toEqual([750, 750, 750, 750]);
  });

  it('ace pot goes only to aces by players in the pot', () => {
    const ace = (player_id: string) => ({ id: player_id, event_id: 'e', player_id, hole: 3 }) as Ace;
    const out = roundPayouts(round, players, [ace('a'), ace('b'), ace('c')], ['t1'], []);
    const acePay = out.filter((p) => p.kind === 'ace');
    expect(acePay).toEqual([{ player_id: 'a', kind: 'ace', cents: 300 }, { player_id: 'c', kind: 'ace', cents: 300 }]);
  });

  it('no ace pot payout when nobody in the pot aced', () => {
    expect(roundPayouts(round, players, [], [], []).length).toBe(0);
  });
});

describe('leaderboard sort', () => {
  const row = (name: string, rounds: number, wins: number, prize: number, ace: number, aces: number, paid: number): LeaderRow =>
    ({ id: name, name, rounds, wins, prize_cents: prize, ace_pot_cents: ace, aces, paid_cents: paid });
  const rows = [row('Amy', 4, 1, 2000, 0, 0, 2400), row('Bo', 2, 1, 1500, 700, 1, 1200), row('Cy', 0, 0, 0, 0, 0, 0), row('Di', 6, 2, 2000, 0, 0, 3600)];
  it('sorts by money won and hides people with no finished rounds', () => {
    expect(sortLeaders(rows, 'won').map((r) => r.name)).toEqual(['Bo', 'Amy', 'Di']);
  });
  it('sorts by net, wins and aces', () => {
    expect(sortLeaders(rows, 'net').map((r) => r.name)).toEqual(['Bo', 'Amy', 'Di']);
    expect(sortLeaders(rows, 'wins').map((r) => r.name)).toEqual(['Di', 'Bo', 'Amy']);
    expect(sortLeaders(rows, 'aces')[0].name).toBe('Bo');
  });
});

describe('rounds on the home screen', () => {
  const r = (round_date: string, start_time: string | null, status: 'open' | 'done' = 'open', created_at = '') => ({ round_date, start_time, status, created_at });
  it('shows open rounds from yesterday on, soonest first, untimed last in a day', () => {
    const list = [r('2026-12-22', null), r('2026-12-22', '19:00:00'), r('2026-12-15', '19:00:00'), r('2026-12-21', '19:00:00', 'done'), r('2026-12-17', '22:00:00'), r('2026-12-20', '18:30:00')];
    expect(upcomingRounds(list, '2026-12-18').map((x) => x.round_date + ' ' + x.start_time)).toEqual(['2026-12-17 22:00:00', '2026-12-20 18:30:00', '2026-12-22 19:00:00', '2026-12-22 null']);
  });
  it('formats days and times', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(fmtTime('19:00:00')).toBe('7 PM');
    expect(fmtTime('18:30:00')).toBe('6:30 PM');
    expect(fmtTime('00:15:00')).toBe('12:15 AM');
    expect(fmtTime(null)).toBe('');
    expect(fmtDay('2026-12-18', '2026-12-18')).toBe('Today');
    expect(fmtDay('2026-12-19', '2026-12-18')).toBe('Tomorrow');
    expect(fmtDay('2026-12-22', '2026-12-18')).toBe('Tue Dec 22');
  });
});
