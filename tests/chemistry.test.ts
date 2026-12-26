import { describe, expect, it } from 'vitest';
import { band, CHEM_INFO, EFFECT_INFO, MIXES } from '../src/content/chemistry';
import { adapt, all, CHEMS, effect, EFFECTS, LINKS, loosen, reasons, settle, signal, type Levels } from '../src/sim/chemistry';

const run = (p: Partial<Levels>, sens = all(1)) => { const l = settle({ ...all(1), ...p }, sens); return { l, s: signal(l, sens) }; };
const word = (e: (typeof EFFECTS)[number], s: Levels) => EFFECT_INFO[e].words[band(effect(e, s))];

describe('chemistry mixer', () => {
  it('stays put on an ordinary day, with every effect in the middle', () => {
    const { l, s } = run({});
    for (const c of CHEMS) expect(l[c]).toBeCloseTo(1, 5);
    for (const e of EFFECTS) { expect(effect(e, s)).toBeCloseTo(1, 5); expect(band(effect(e, s))).toBe(2); expect(reasons(e, s)).toEqual([]); }
  });
  it('settles at sensible levels for any setting', () => {
    for (const c of CHEMS) for (const v of [0, 0.5, 2]) {
      const a = settle({ ...all(1), [c]: v }), b = settle({ ...all(1), [c]: v }, all(1), a);
      for (const k of CHEMS) { expect(a[k]).toBeGreaterThanOrEqual(0); expect(a[k]).toBeLessThanOrEqual(2.4); expect(b[k]).toBeCloseTo(a[k], 3); }
    }
  });
  it('spreads each change in the direction its link describes', () => {
    for (const k of LINKS) {
      const direct = run({ [k.from]: 1.5 }).l[k.to] - 1;
      // indirect routes can soften a weak link, but none of the strong ones may flip
      if (Math.abs(k.w) >= 0.15) expect(Math.sign(direct), `${k.from}→${k.to}`).toBe(Math.sign(k.w));
    }
  });
  it('more dopamine: more drive and movement, less acetylcholine; too much spoils focus', () => {
    const up = run({ da: 1.5 });
    expect(effect('drive', up.s)).toBeGreaterThan(1.2); expect(effect('move', up.s)).toBeGreaterThan(1.2); expect(up.l.ach).toBeLessThan(1);
    expect(effect('focus', run({ da: 2 }).s)).toBeLessThan(0.9);
  });
  it('presets do what their notes say', () => {
    const p = (id: string) => run(MIXES.find((m) => m.id === id)!.set).s;
    expect(effect('alert', p('coffee'))).toBeGreaterThan(1.1);
    expect(band(effect('alert', p('sleep')))).toBe(0);
    expect(band(effect('move', p('parkinson')))).toBe(0); expect(p('parkinson').ach).toBeGreaterThan(1);
    expect(effect('calm', p('stress'))).toBeLessThan(0.7); expect(effect('focus', p('stress'))).toBeLessThan(0.9);
    expect(effect('calm', p('alcohol'))).toBeGreaterThan(1.2); expect(effect('learn', p('alcohol'))).toBeLessThan(0.8);
    expect(effect('patience', p('ssri'))).toBeGreaterThan(1.1);
    expect(word('activity', run({ gaba: 0.25 }).s)).toBe('seizure risk');
  });
  it('weeks of alcohol, then stopping, leaves the brain overexcited', () => {
    const used = settle(MIXES.find((m) => m.id === 'alcohol')!.set), sens = adapt(used);
    expect(sens.gaba).toBeLessThan(1); expect(sens.glu).toBeGreaterThan(1);
    expect(effect('activity', run({}, sens).s)).toBeGreaterThan(1.3);
  });
  it('an SSRI acts more strongly after weeks, and stopping leaves a small dip', () => {
    const set = MIXES.find((m) => m.id === 'ssri')!.set, first = settle(set), sens = adapt(first);
    expect(signal(settle(loosen(set, 1.9), sens), sens).ser).toBeGreaterThan(first.ser);
    expect(run({}, sens).s.ser).toBeLessThan(1);
  });
  it('explains effects by the right chemical', () => {
    expect(reasons('move', run({ da: 0.25 }).s)[0].chem).toBe('da');
    for (const c of CHEMS) expect(CHEM_INFO[c].more.length).toBeGreaterThan(15);
  });
});
