// Scores are saved on the phone first, then sent. Nothing is lost when signal drops.

export type PendingScore = { team_id: string; hole: number; strokes: number | null; at: string };
export type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void };

const KEY = 'gd.pending';

export class ScoreQueue {
  constructor(private store: KV, private send: (p: PendingScore) => Promise<void>) {}

  all(): PendingScore[] {
    try { return JSON.parse(this.store.getItem(KEY) || '[]'); } catch { return []; }
  }

  private save(items: PendingScore[]) { this.store.setItem(KEY, JSON.stringify(items)); }

  /** Keeps only the newest edit for each team and hole. */
  add(p: PendingScore) {
    const items = this.all().filter((x) => !(x.team_id === p.team_id && x.hole === p.hole));
    items.push(p);
    this.save(items);
  }

  private busy = false;

  /** Sends in order; stops at the first failure and tries again later. Returns how many are still waiting. */
  async flush(): Promise<number> {
    if (this.busy) return this.all().length;
    this.busy = true;
    try {
      for (const p of this.all()) {
        try {
          await this.send(p);
        } catch (e) {
          if (isPermanent(e)) { this.drop(p); continue; }
          break;
        }
        this.drop(p);
      }
    } finally {
      this.busy = false;
    }
    return this.all().length;
  }

  private drop(p: PendingScore) {
    // Remove only if nobody changed that hole again while it was sending.
    this.save(this.all().filter((x) => !(x.team_id === p.team_id && x.hole === p.hole && x.at === p.at)));
  }
}

/** Errors the server will repeat forever (round finished, team removed). Network errors are not permanent. */
export function isPermanent(e: unknown): boolean {
  const msg = String((e as { message?: string })?.message ?? e);
  return /finished|not found|out of range/i.test(msg);
}
