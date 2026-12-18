// Pure game logic: no network, easy to test.

export type Player = { id: string; event_id: string; name: string; in_ace: boolean; paid: boolean; team_id: string | null; created_at: string; roster_id?: string | null };
export type Team = { id: string; event_id: string; num: number; card_id: string | null };
export type Card = { id: string; event_id: string; num: number; start_hole: number | null };
export type Score = { team_id: string; hole: number; strokes: number; updated_at: string };
export type Ace = { id: string; event_id: string; player_id: string; hole: number };
export type Course = { id: string; name: string; locality: string | null; holes: number; pars: number[] | null; source: string; lat: number | null; lon: number | null };
export type LatLon = [number, number];
/** same_as: this hole is played from the same tee and basket as that earlier hole number (1-based). */
export type LayoutHole = { label: string; par: number; tee: LatLon | null; basket: LatLon | null; same_as?: number | null };
export type Layout = { id: string; course_id: string; name: string; holes: LayoutHole[] };
export type Round = {
  id: string; code: string; round_date: string; course_id: string | null; course_name: string; layout_id: string | null; hole_labels: string[] | null; layout_holes: LayoutHole[] | null; pars: number[];
  entry_cents: number; ace_cents: number; ace_carry_in_cents: number; second_back: boolean; status: 'open' | 'done' | 'cancelled'; start_time?: string | null;
};

export type Rng = () => number;

export function shuffle<T>(items: T[], rng: Rng = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Random pairs from the players left. With an odd count the last player is alone (organizer decides what to do). */
export function randomPairs(playerIds: string[], rng: Rng = Math.random): string[][] {
  const s = shuffle(playerIds, rng);
  const out: string[][] = [];
  for (let i = 0; i < s.length; i += 2) out.push(s.slice(i, i + 2));
  return out;
}

/** Card sizes for T teams with at most `perCard` per card, never leaving a team alone on a card. */
export function cardSizes(teamCount: number, perCard: number): number[] {
  if (teamCount <= 0) return [];
  let n = Math.ceil(teamCount / perCard);
  const sizesFor = (k: number) => Array.from({ length: k }, (_, i) => Math.floor(teamCount / k) + (i < teamCount % k ? 1 : 0));
  let sizes = sizesFor(n);
  if (n > 1 && perCard >= 2 && sizes.some((s) => s === 1)) sizes = sizesFor(n - 1);
  return sizes;
}

export type CardPlan = { start_hole: number | null; team_ids: string[] };

/** Groups teams into cards. Start holes are left for the organizer to pick. */
export function planCards(teamIds: string[], perCard: number, rng?: Rng): CardPlan[] {
  const ids = rng ? shuffle(teamIds, rng) : teamIds.slice();
  let k = 0;
  return cardSizes(ids.length, perCard).map((size) => ({ start_hole: null, team_ids: ids.slice(k, (k += size)) }));
}

/** Holes in playing order for a card that starts on `start` (shotgun start wraps around). */
export function holeOrder(start: number, holes: number): number[] {
  return Array.from({ length: holes }, (_, i) => ((start - 1 + i) % holes) + 1);
}

export type Standing = { teamId: string; num: number; strokes: number; toPar: number; thru: number; pos: string };

export function standings(teams: Team[], scores: Score[], pars: number[]): Standing[] {
  const rows = teams.map((t) => {
    const mine = scores.filter((s) => s.team_id === t.id && s.hole >= 1 && s.hole <= pars.length);
    const strokes = mine.reduce((a, s) => a + s.strokes, 0);
    const par = mine.reduce((a, s) => a + pars[s.hole - 1], 0);
    return { teamId: t.id, num: t.num, strokes, toPar: strokes - par, thru: mine.length, pos: '' };
  });
  const played = rows.filter((r) => r.thru > 0).sort((a, b) => a.toPar - b.toPar || b.thru - a.thru || a.num - b.num);
  const notYet = rows.filter((r) => r.thru === 0).sort((a, b) => a.num - b.num);
  played.forEach((r, i) => {
    const first = played.findIndex((x) => x.toPar === r.toPar);
    const tied = played.filter((x) => x.toPar === r.toPar).length > 1;
    r.pos = (tied ? 'T' : '') + (first + 1);
    void i;
  });
  notYet.forEach((r) => (r.pos = '–'));
  return [...played, ...notYet];
}

export function fmtToPar(n: number): string {
  return n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`;
}

export function dollars(cents: number): string {
  return (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);
}

export type Money = { players: number; paid: number; entryPot: number; aceIn: number; acePot: number; first: number; second: number };

/** 1st place takes the entry pot. If the organizer switches it on, 2nd place gets their own entries back first.
 *  The ace pot is every ace-pot dollar this round plus what rolled over from last time. */
export function money(round: Round, players: Player[], secondTeamSize = 2): Money {
  const entryPot = players.length * round.entry_cents;
  const aceIn = players.filter((p) => p.in_ace).length;
  const acePot = aceIn * round.ace_cents + round.ace_carry_in_cents;
  const second = round.second_back ? Math.min(entryPot, secondTeamSize * round.entry_cents) : 0;
  return { players: players.length, paid: players.filter((p) => p.paid).length, entryPot, aceIn, acePot, first: entryPot - second, second };
}

/** What rolls into the next round's ace pot: the whole pot if nobody aced, otherwise nothing. */
export function aceRollover(round: Round, players: Player[], aceCount: number): number {
  return aceCount > 0 ? 0 : money(round, players).acePot;
}

/** Straight-line distance between two points in feet (haversine). */
export function distanceFeet(a: LatLon, b: LatLon): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h)) * 3.28084;
}

/** The hole with its tee and basket filled in from the hole it repeats, if any. */
export function resolveHole(holes: LayoutHole[], i: number): LayoutHole | undefined {
  const h = holes[i];
  const src = h?.same_as ? holes[h.same_as - 1] : undefined;
  return h && src ? { ...h, tee: src.tee, basket: src.basket } : h;
}

export function holeLength(h: LayoutHole | undefined): number | null {
  return h?.tee && h.basket ? Math.round(distanceFeet(h.tee, h.basket)) : null;
}

/** Adds a second loop: one new hole for each existing hole, numbered on, using the same tee and basket. */
export function playTwice(holes: LayoutHole[]): LayoutHole[] {
  const n = holes.length;
  const numeric = holes.every((h, i) => h.label === String(i + 1));
  return [...holes, ...holes.map((h, i) => ({ label: numeric ? String(n + i + 1) : `${h.label}b`.slice(0, 8), par: h.par, tee: null, basket: null, same_as: h.same_as ?? i + 1 }))];
}

/** A new layout: one hole per course hole, pars from the course where known. */
export function blankLayoutHoles(holes: number, pars: number[] | null): LayoutHole[] {
  return Array.from({ length: holes }, (_, i) => ({ label: String(i + 1), par: pars?.[i] ?? 3, tee: null, basket: null }));
}

/** Moves hole `from` to position `to` (0-based). Holes keep their spots: a repeat whose source would come after it
 *  gets its own copy of the tee and basket. Plain numbered labels follow their new position. */
export function moveHole(holes: LayoutHole[], from: number, to: number): LayoutHole[] {
  if (from === to || from < 0 || to < 0 || from >= holes.length || to >= holes.length) return holes;
  const order = holes.map((_, i) => i);
  order.splice(to, 0, order.splice(from, 1)[0]);
  const newPos = new Map(order.map((old, k) => [old, k] as const));
  return order.map((old, k) => {
    const h = holes[old];
    const label = h.label === String(old + 1) ? String(k + 1) : h.label;
    if (!h.same_as) return { ...h, label };
    const src = newPos.get(h.same_as - 1)!;
    if (src < k) return { ...h, label, same_as: src + 1 };
    const r = resolveHole(holes, old)!;
    return { ...h, label, tee: r.tee, basket: r.basket, same_as: null };
  });
}

export type Result = 'ace' | 'eagle' | 'birdie' | 'par' | 'bogey' | 'double';
/** What a score on one hole counts as. A hole in one is an ace even on a par 2. */
export function scoreResult(strokes: number, par: number): Result {
  if (strokes === 1) return 'ace';
  const d = strokes - par;
  return d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'double';
}
export const RESULT_NAME: Record<Result, string> = { ace: 'Ace!', eagle: 'Eagle', birdie: 'Birdie', par: 'Par', bogey: 'Bogey', double: 'Double+' };

/** One team's score against par over the holes it has played. */
export function teamToPar(teamId: string, scores: Score[], pars: number[]): { toPar: number; thru: number; strokes: number } {
  const mine = scores.filter((s) => s.team_id === teamId && s.hole >= 1 && s.hole <= pars.length);
  const strokes = mine.reduce((a, s) => a + s.strokes, 0);
  return { strokes, thru: mine.length, toPar: strokes - mine.reduce((a, s) => a + pars[s.hole - 1], 0) };
}

/** How a card did on one hole, for the hole strip: nobody scored yet, some teams scored,
 *  or (once every team has a score) whether the card averaged under, at or over par. */
export function cardHoleResult(teamIds: string[], scores: Score[], hole: number, par: number): 'none' | 'partial' | 'under' | 'par' | 'over' {
  const got = teamIds.map((t) => scores.find((s) => s.team_id === t && s.hole === hole)?.strokes).filter((v): v is number => v != null);
  if (!got.length) return 'none';
  if (got.length < teamIds.length) return 'partial';
  const d = got.reduce((a, v) => a + v - par, 0);
  return d < 0 ? 'under' : d === 0 ? 'par' : 'over';
}

/** What players call each card: its start hole, with A, B… when two cards start on the same hole
 *  (the usual shotgun way), or its first team's names while no start hole is set. No card numbers. */
export function cardNames(cards: Card[], teams: Team[], teamName: (t: Team) => string, label: (hole: number) => string): Map<string, string> {
  const out = new Map<string, string>();
  const sorted = [...cards].sort((a, b) => a.num - b.num);
  for (const c of sorted) {
    if (c.start_hole) {
      const same = sorted.filter((x) => x.start_hole === c.start_hole);
      const l = label(c.start_hole);
      const letter = same.length > 1 ? (/^\d+$/.test(l) ? '' : '-') + String.fromCharCode(65 + same.indexOf(c)) : '';
      out.set(c.id, `Hole ${l}${letter}`);
    } else {
      const first = teams.filter((t) => t.card_id === c.id).sort((a, b) => a.num - b.num)[0];
      out.set(c.id, first ? `Card with ${teamName(first)}` : 'Empty card');
    }
  }
  return out;
}

export type Payout = { player_id: string; kind: 'first' | 'second' | 'ace'; cents: number };

/** Teams that finished 1st and 2nd by score, ties included (both lists empty before anyone scores). */
export function placeGroups(rows: Standing[]): { first: string[]; second: string[] } {
  const played = rows.filter((r) => r.thru > 0);
  if (!played.length) return { first: [], second: [] };
  const best = Math.min(...played.map((r) => r.toPar));
  const rest = played.filter((r) => r.toPar !== best);
  const next = rest.length ? Math.min(...rest.map((r) => r.toPar)) : null;
  return { first: played.filter((r) => r.toPar === best).map((r) => r.teamId), second: rest.filter((r) => r.toPar === next).map((r) => r.teamId) };
}

/** Splits `cents` as evenly as whole cents allow; the first ones get any leftover cent. */
export function splitCents(cents: number, ways: number): number[] {
  if (ways <= 0) return [];
  const base = Math.floor(cents / ways);
  return Array.from({ length: ways }, (_, i) => base + (i < cents - base * ways ? 1 : 0));
}

/**
 * Who gets paid when a round finishes. `firstTeams` / `secondTeams` are the teams the organizer settled on
 * (more than one means they split it). Each team's share is split between its players.
 * 2nd gets its entries back only if the round has that switch on. The ace pot is split evenly per ace,
 * counting only aces by players who were in the ace pot.
 */
export function roundPayouts(round: Round, players: Player[], aces: Ace[], firstTeams: string[], secondTeams: string[]): Payout[] {
  const out: Payout[] = [];
  const onTeam = (t: string) => players.filter((p) => p.team_id === t);
  const pay = (teamIds: string[], cents: number, kind: Payout['kind']) => {
    const shares = splitCents(cents, teamIds.length);
    teamIds.forEach((t, i) => { const ps = onTeam(t); splitCents(shares[i], ps.length).forEach((c, j) => c > 0 && out.push({ player_id: ps[j].id, kind, cents: c })); });
  };
  const secondOn = round.second_back && secondTeams.length > 0 && firstTeams.length > 0;
  const secondSize = secondOn ? Math.round(secondTeams.reduce((a, t) => a + onTeam(t).length, 0) / secondTeams.length) : 2;
  const m = money(round, players, secondSize);
  if (firstTeams.length) pay(firstTeams, secondOn ? m.first : m.entryPot, 'first');
  if (secondOn) pay(secondTeams, m.second, 'second');
  const inPot = aces.filter((a) => players.find((p) => p.id === a.player_id)?.in_ace);
  splitCents(m.acePot, inPot.length).forEach((c, i) => c > 0 && out.push({ player_id: inPot[i].player_id, kind: 'ace', cents: c }));
  return out;
}

export type LeaderRow = { id: string; name: string; rounds: number; wins: number; prize_cents: number; ace_pot_cents: number; aces: number; paid_cents: number };
export type LeaderSort = 'won' | 'net' | 'wins' | 'aces';
/** Leaderboard order: by the chosen stat, then fewer rounds (better rate), then name. */
export function sortLeaders(rows: LeaderRow[], by: LeaderSort): LeaderRow[] {
  const v = (r: LeaderRow) => (by === 'won' ? r.prize_cents + r.ace_pot_cents : by === 'net' ? r.prize_cents + r.ace_pot_cents - r.paid_cents : by === 'wins' ? r.wins : r.aces);
  return rows.filter((r) => r.rounds > 0).sort((a, b) => v(b) - v(a) || a.rounds - b.rounds || a.name.localeCompare(b.name));
}

/** Adds days to a YYYY-MM-DD date (no time zones involved). */
export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Rounds for the home screen: not finished, dated yesterday or later (late rounds run past midnight), soonest first. */
export function upcomingRounds<T extends Pick<Round, 'status' | 'round_date' | 'start_time'> & { created_at?: string }>(rounds: T[], today: string): T[] {
  const from = addDays(today, -1);
  const t = (r: T) => r.start_time ?? '99';
  return rounds
    .filter((r) => r.status === 'open' && r.round_date >= from)
    .sort((a, b) => a.round_date.localeCompare(b.round_date) || t(a).localeCompare(t(b)) || (a.created_at ?? '').localeCompare(b.created_at ?? ''));
}

/** "7 PM" or "6:30 PM" from a database time like "19:00:00". */
export function fmtTime(t: string | null | undefined): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Today", "Tomorrow", "Yesterday", or "Mon Dec 22". */
export function fmtDay(iso: string, today: string): string {
  if (iso === today) return 'Today';
  if (iso === addDays(today, 1)) return 'Tomorrow';
  if (iso === addDays(today, -1)) return 'Yesterday';
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(',', '');
}
