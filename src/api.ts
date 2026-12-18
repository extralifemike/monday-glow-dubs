import { createClient } from '@supabase/supabase-js';
import { aceRollover, addDays, upcomingRounds } from './logic';
import type { Ace, Card, Course, LeaderRow, Layout, LayoutHole, Payout, Player, Round, Score, Team } from './logic';
import { ScoreQueue, PendingScore } from './queue';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const configured = Boolean(url && anon);
export const db = createClient(url || 'http://localhost', anon || 'missing', { auth: { persistSession: false } });

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(/could not find the function/i.test(error.message) ? 'The database is missing an update. Run the newest file in supabase/migrations in the Supabase SQL Editor (see the README).' : error.message);
  return data as T;
}

async function rows<T>(q: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ---------- this phone ----------
/** `self` is the saved player this phone belongs to, so joining next week is one tap. */
type Local = { orgKeys: Record<string, string>; me: Record<string, string>; recent: { code: string; course: string; date: string }[]; self?: { id: string; name: string } };
export function local(): Local {
  try { return { orgKeys: {}, me: {}, recent: [], ...JSON.parse(localStorage.getItem('gd.local') || '{}') }; }
  catch { return { orgKeys: {}, me: {}, recent: [] }; }
}
export function saveLocal(change: (l: Local) => void) {
  const l = local(); change(l); localStorage.setItem('gd.local', JSON.stringify(l));
}
export function forget(code: string) {
  saveLocal((l) => { l.recent = l.recent.filter((r) => r.code !== code); delete l.me[code]; });
}
/** Notes that this phone has opened a round (the update pop-up uses it to tell returning players from new ones). */
export function remember(round: Round) {
  saveLocal((l) => {
    l.recent = [{ code: round.code, course: round.course_name, date: round.round_date }, ...l.recent.filter((r) => r.code !== round.code)].slice(0, 6);
  });
}

// ---------- reads ----------
export type RoundData = { round: Round; players: Player[]; teams: Team[]; cards: Card[]; scores: Score[]; aces: Ace[]; payouts: Payout[] };

export async function loadRound(code: string): Promise<RoundData | null> {
  const { data, error } = await db.from('events').select('*').eq('code', code.toUpperCase()).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const id = (data as Round).id;
  const [players, teams, cards, scores, aces, payouts] = await Promise.all([
    rows<Player>(db.from('players').select('*').eq('event_id', id).order('created_at')),
    rows<Team>(db.from('teams').select('*').eq('event_id', id).order('num')),
    rows<Card>(db.from('cards').select('*').eq('event_id', id).order('num')),
    rows<Score>(db.from('scores').select('team_id,hole,strokes,updated_at').eq('event_id', id)),
    rows<Ace>(db.from('aces').select('*').eq('event_id', id)),
    // Payouts only exist once database update 004 has been run; until then there are none.
    rows<Payout>(db.from('payouts').select('player_id,kind,cents').eq('event_id', id)).catch(() => [] as Payout[]),
  ]);
  return { round: data as Round, players, teams, cards, scores, aces, payouts };
}

/** Ace pot left over from the most recent finished round (0 if someone in the pot aced it). */
export async function lastAceRollover(): Promise<{ cents: number; from: string } | null> {
  const { data } = await db.from('events').select('*').eq('status', 'done').order('round_date', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const r = data as Round;
  const [players, aces] = await Promise.all([
    rows<Player>(db.from('players').select('*').eq('event_id', r.id)),
    rows<{ player_id: string }>(db.from('aces').select('player_id').eq('event_id', r.id)),
  ]);
  const inPot = aces.filter((a) => players.find((p) => p.id === a.player_id)?.in_ace).length;
  return { cents: aceRollover(r, players, inPot), from: `${r.course_name}, ${r.round_date}` };
}

export const loadCourses = () => rows<Course>(db.from('courses').select('id,name,locality,holes,pars,source,lat,lon').order('name'));
export const loadCourse = async (id: string) => (await rows<Course>(db.from('courses').select('id,name,locality,holes,pars,source,lat,lon').eq('id', id)))[0] ?? null;
export type UpcomingRound = Round & { created_at: string; playerCount: number };
/** Open rounds for the home screen (anyone can see these; organizer keys are never in this table). */
export async function loadUpcoming(today: string): Promise<UpcomingRound[]> {
  const list = upcomingRounds(await rows<Round & { created_at: string }>(db.from('events').select('*').eq('status', 'open').gte('round_date', addDays(today, -1))), today).slice(0, 8);
  if (!list.length) return [];
  const ps = await rows<{ event_id: string }>(db.from('players').select('event_id').in('event_id', list.map((r) => r.id)));
  return list.map((r) => ({ ...r, playerCount: ps.filter((p) => p.event_id === r.id).length }));
}

export type PastRound = { id: string; code: string; course_name: string; round_date: string; status: Round['status'] };
type PastRow = PastRound & { start_time: string | null; created_at: string };
/** Every finished round, newest first, plus old ones nobody finished (they've dropped off the Rounds list). */
export async function loadPast(today: string): Promise<PastRound[]> {
  const cols = 'id,code,course_name,round_date,start_time,status,created_at';
  const [done, open] = await Promise.all([
    rows<PastRow>(db.from('events').select(cols).eq('status', 'done')),
    rows<PastRow>(db.from('events').select(cols).eq('status', 'open').lt('round_date', today)),
  ]);
  const listed = new Set(upcomingRounds(open, today).map((r) => r.id));
  return [...done, ...open.filter((r) => !listed.has(r.id))]
    .sort((a, b) => b.round_date.localeCompare(a.round_date) || b.created_at.localeCompare(a.created_at));
}
/** Who took 1st in each round, by round id: partners joined with &, tied teams with a slash. From the saved payouts. */
export async function loadWinners(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const list = await rows<{ event_id: string; players: { name: string; team_id: string | null } | null }>(
    db.from('payouts').select('event_id,players(name,team_id)').eq('kind', 'first').in('event_id', ids) as never);
  const out: Record<string, string> = {};
  for (const id of ids) {
    const teams = new Map<string, string[]>();
    for (const p of list) if (p.event_id === id && p.players) teams.set(p.players.team_id ?? '', [...(teams.get(p.players.team_id ?? '') ?? []), p.players.name]);
    out[id] = [...teams.values()].map((n) => n.join(' & ')).join(' / ');
  }
  return out;
}

export type RosterEntry = { id: string; name: string };
export const loadRoster = () => rows<RosterEntry>(db.from('roster').select('id,name').order('name'));
export const loadLeaderboard = () => rows<LeaderRow>(db.from('leaderboard').select('*'));
export const loadLayouts = (courseId: string) => rows<Layout>(db.from('layouts').select('*').eq('course_id', courseId).order('updated_at', { ascending: false }));

/** Calls `onChange` whenever anything in this round changes. Returns an unsubscribe function. */
export function watchRound(eventId: string, onChange: () => void): () => void {
  const ch = db.channel(`round-${eventId}`);
  for (const table of ['players', 'teams', 'cards', 'scores', 'aces', 'payouts']) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `event_id=eq.${eventId}` }, onChange);
  }
  ch.on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, onChange);
  ch.subscribe();
  return () => { db.removeChannel(ch); };
}

// ---------- writes ----------
export const api = {
  createRound: (a: { course_id: string; layout_id: string | null; round_date: string; start_time: string | null; pars: number[]; entry: number; ace: number; carry: number; secondBack: boolean }) =>
    rpc<{ id: string; code: string; organizer_key: string }>('create_round', {
      p_course_id: a.course_id, p_layout_id: a.layout_id, p_round_date: a.round_date, p_start_time: a.start_time, p_pars: a.pars, p_entry_cents: a.entry,
      p_ace_cents: a.ace, p_ace_carry_in_cents: a.carry, p_second_back: a.secondBack,
    }),
  updateRound: (r: Round, key: string, change: Partial<Round>) => {
    const n = { ...r, ...change };
    return rpc('update_event', {
      p_event: r.id, p_key: key, p_pars: n.pars, p_entry_cents: n.entry_cents, p_ace_cents: n.ace_cents,
      p_ace_carry_in_cents: n.ace_carry_in_cents, p_second_back: n.second_back, p_status: n.status,
    });
  },
  /** Join as a saved player (by id), or by name, which adds them to the saved players if new. */
  setRoundTime: (eventId: string, key: string, date: string, time: string | null) =>
    rpc('set_round_time', { p_event: eventId, p_key: key, p_round_date: date, p_start_time: time }),
  join: (code: string, name: string, inAce: boolean, rosterId: string | null = null) =>
    rpc<Player>('join_round', { p_code: code, p_name: name, p_in_ace: inAce, p_roster_id: rosterId }),
  cancelRound: (eventId: string, key: string) => rpc('cancel_round', { p_event: eventId, p_key: key }),
  adminTakeRound: (eventId: string, pin: string) => rpc<{ status: 'ok' | 'wrong' | 'locked' | 'nopin'; key?: string }>('admin_take_round', { p_event: eventId, p_pin: pin }),
  leaveRound: (playerId: string) => rpc('leave_round', { p_player: playerId }),
  removeRoster: (eventId: string, key: string, rosterId: string) => rpc('remove_roster', { p_event: eventId, p_key: key, p_roster: rosterId }),
  finishRound: (eventId: string, key: string, payouts: Payout[]) => rpc('finish_round', { p_event: eventId, p_key: key, p_payouts: payouts }),
  updatePlayer: (eventId: string, key: string, p: Player) =>
    rpc('update_player', { p_event: eventId, p_key: key, p_player: p.id, p_name: p.name, p_in_ace: p.in_ace, p_paid: p.paid }),
  removePlayer: (eventId: string, key: string, playerId: string) => rpc('remove_player', { p_event: eventId, p_key: key, p_player: playerId }),
  addTeams: (eventId: string, key: string, groups: string[][]) => rpc('add_teams', { p_event: eventId, p_key: key, p_groups: groups }),
  breakTeam: (eventId: string, key: string, teamId: string) => rpc('break_team', { p_event: eventId, p_key: key, p_team: teamId }),
  setCards: (eventId: string, key: string, cards: { start_hole: number | null; team_ids: string[] }[]) =>
    rpc('set_cards', { p_event: eventId, p_key: key, p_cards: cards }),
  addAce: (eventId: string, key: string, playerId: string, hole: number) => rpc('add_ace', { p_event: eventId, p_key: key, p_player: playerId, p_hole: hole }),
  removeAce: (eventId: string, key: string, aceId: string) => rpc('remove_ace', { p_event: eventId, p_key: key, p_ace: aceId }),
  checkOrganizer: (eventId: string, key: string) => rpc<boolean>('check_organizer', { p_event: eventId, p_key: key }),
  addCourse: (name: string, locality: string, holes: number, pars: number[] | null) =>
    rpc<Course>('add_course', { p_name: name, p_locality: locality, p_holes: holes, p_pars: pars }),
  saveLayout: (id: string | null, courseId: string, name: string, holes: LayoutHole[]) =>
    rpc<Layout>('save_layout', { p_id: id, p_course_id: courseId, p_name: name, p_holes: holes }),
  deleteLayout: (id: string) => rpc<null>('delete_layout', { p_id: id }),
  updateCourse: (id: string, holes: number, pars: number[] | null) => rpc<Course>('update_course', { p_id: id, p_holes: holes, p_pars: pars }),
};

/** Makes this phone the round's organizer if the admin PIN is right, and returns the organizer key. */
export async function takeRound(round: { id: string; code: string }, pin: string): Promise<string> {
  const r = await api.adminTakeRound(round.id, pin);
  if (r.status === 'ok' && r.key) { const key = r.key; saveLocal((l) => { l.orgKeys[round.code] = key; }); return key; }
  throw new Error(r.status === 'wrong' ? 'That admin PIN is wrong.' : r.status === 'locked' ? 'Too many wrong PINs. Try again in 15 minutes.' : 'No admin PIN is set yet. See the README.');
}

export const scoreQueue = new ScoreQueue(localStorage, (p: PendingScore) =>
  rpc('set_score', { p_team: p.team_id, p_hole: p.hole, p_strokes: p.strokes, p_at: p.at }));
