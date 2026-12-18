// Checks that every database call in api.ts uses a function and argument names that exist in the SQL.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const sql = ['001_glow_doubles', '004_roster', '005_upcoming_rounds', '006_leave_cancel', '007_admin_pin'].map((f) => readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).join('\n');
const ts = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');

const fns = new Map<string, string[]>();
for (const m of sql.matchAll(/create or replace function (\w+)\(([^)]*)\)/g)) {
  fns.set(m[1], m[2].split(',').map((a) => a.trim().split(/\s+/)[0]).filter(Boolean));
}

describe('api.ts matches the SQL functions', () => {
  const calls = [...ts.matchAll(/rpc(?:<[^>]*>)?\('(\w+)', \{([^}]*)\}/g)];
  it('finds the calls', () => expect(calls.length).toBeGreaterThan(10));
  for (const c of calls) {
    it(c[1], () => {
      const args = [...c[2].matchAll(/(p_\w+)\s*:/g)].map((x) => x[1]).sort();
      expect(fns.has(c[1])).toBe(true);
      expect(args).toEqual([...fns.get(c[1])!].sort());
    });
  }
  it('set_score is called by the offline queue', () => expect(ts).toContain("rpc('set_score', { p_team: p.team_id, p_hole: p.hole, p_strokes: p.strokes, p_at: p.at })"));
});
