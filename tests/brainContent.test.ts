import { describe, expect, it } from 'vitest';
import { structureById } from '../src/content/regions';
import { SCENARIOS } from '../src/content/scenarios';
import { FIND_IT } from '../src/content/findit';
import { systemById } from '../src/content/systems';

describe('brain learning content', () => {
  it('scenario steps point at real structures and pathways', () => {
    for (const s of SCENARIOS) {
      if (s.pathway) expect(systemById.has(s.pathway), s.id).toBe(true);
      for (const st of s.steps) for (const r of st.regions) expect(structureById.has(r), `${s.id}: ${r}`).toBe(true);
    }
  });
  it('find-it answers exist and match their tier', () => {
    for (const q of FIND_IT) {
      const s = structureById.get(q.answer);
      expect(s, q.answer).toBeTruthy();
      if (q.tier === 2) expect(s!.kind).toBe('area');
    }
    expect([1, 2, 3].every((t) => FIND_IT.filter((q) => q.tier === t).length >= 4)).toBe(true);
  });
});
