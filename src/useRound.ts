import { useCallback, useEffect, useRef, useState } from 'react';
import { loadRound, RoundData, scoreQueue, watchRound } from './api';
import type { Score } from './logic';

/** Live round data: realtime updates, a 15 s safety refresh, and this phone's unsent scores on top. */
export function useRound(code: string) {
  const [data, setData] = useState<RoundData | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(scoreQueue.all().length);
  const [tick, setTick] = useState(0);
  const loading = useRef(false);
  const again = useRef(false);

  const refresh = useCallback(async () => {
    if (loading.current) { again.current = true; return; }
    loading.current = true;
    try {
      do {
        again.current = false;
        const d = await loadRound(code);
        setData(d);
        setError('');
      } while (again.current);
    } catch (e) {
      setError(navigator.onLine ? String((e as Error).message) : 'No signal. Showing what this phone has.');
    } finally {
      loading.current = false;
    }
  }, [code]);

  const flush = useCallback(async () => {
    const before = scoreQueue.all().length;
    const left = await scoreQueue.flush();
    setPending(left);
    if (left < before) refresh();
  }, [refresh]);

  useEffect(() => { refresh(); }, [refresh]);

  const eventId = data?.round.id;
  useEffect(() => {
    if (!eventId) return;
    return watchRound(eventId, () => refresh());
  }, [eventId, refresh]);

  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') { refresh(); flush(); } };
    const poll = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 15000);
    const send = setInterval(flush, 5000);
    window.addEventListener('online', back);
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(poll); clearInterval(send); window.removeEventListener('online', back); document.removeEventListener('visibilitychange', back); };
  }, [refresh, flush]);

  /** Save a score on this phone, show it at once, and send it when possible. */
  const setScore = useCallback((team_id: string, hole: number, strokes: number | null) => {
    scoreQueue.add({ team_id, hole, strokes, at: new Date().toISOString() });
    setPending(scoreQueue.all().length);
    setTick((t) => t + 1);
    flush();
  }, [flush]);

  // Unsent scores from this phone win over what the server last said.
  let scores: Score[] = data?.scores ?? [];
  const mine = scoreQueue.all();
  if (mine.length) {
    const key = (s: { team_id: string; hole: number }) => `${s.team_id}:${s.hole}`;
    const over = new Map(mine.map((p) => [key(p), p]));
    scores = scores.filter((s) => !over.has(key(s)));
    for (const p of mine) if (p.strokes != null) scores.push({ team_id: p.team_id, hole: p.hole, strokes: p.strokes, updated_at: p.at });
  }
  void tick;

  return { data, scores, error, pending, refresh, setScore };
}
