import { describe, expect, it } from 'vitest';
import updates from './updates.json';

describe('updates.json', () => {
  it('lists updates newest first, each with its own number, a date and notes', () => {
    updates.forEach((u, i) => {
      if (i) expect(u.v).toBeLessThan(updates[i - 1].v);
      expect(u.date).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(u.notes.length).toBeGreaterThan(0);
    });
  });
});
