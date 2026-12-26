import { create } from 'zustand';
import { adapt, all, CHEMS, loosen, step, type Chem, type Levels } from '../sim/chemistry';
import { MIXES } from '../content/chemistry';

interface MixState {
  /** your settings, 1 = ordinary */
  supply: Levels;
  /** where the levels are right now, after everything has pushed on everything */
  level: Levels;
  /** how sensitive the receivers are; changes only when weeks pass */
  sens: Levels;
  /** serotonin's loosened brake after weeks of extra serotonin */
  gain: number;
  /** preset in use, until a slider is touched */
  mix: string | null;
  /** chemical being looked at */
  focus: Chem;
  setSupply: (c: Chem, v: number) => void;
  useMix: (id: string) => void;
  weeks: () => void;
  reset: () => void;
  look: (c: Chem) => void;
  tick: (dt: number) => void;
}

const lead = (s: Levels): Chem => CHEMS.reduce((a, b) => (Math.abs(s[b] - 1) > Math.abs(s[a] - 1) + 1e-6 ? b : a), 'da' as Chem);

export const useMixer = create<MixState>((set, get) => ({
  supply: all(1), level: all(1), sens: all(1), gain: 1, mix: 'day', focus: 'da',
  setSupply: (c, v) => set((s) => ({ supply: { ...s.supply, [c]: v }, mix: null, focus: c })),
  // a preset changes the supply but not the receivers, so going back to normal after weeks shows withdrawal
  useMix: (id) => { const m = MIXES.find((x) => x.id === id)!; set({ supply: { ...m.set }, mix: id, focus: lead(m.set) }); },
  weeks: () => set((s) => ({ sens: adapt(s.level), gain: s.supply.ser > 1.1 ? 1.9 : 1 })),
  reset: () => set({ supply: all(1), sens: all(1), gain: 1, mix: 'day', focus: 'da' }),
  look: (focus) => set({ focus }),
  tick: (dt) => {
    const s = get(), next = step(s.level, loosen(s.supply, s.gain), s.sens, dt);
    if (CHEMS.some((c) => Math.abs(next[c] - s.level[c]) > 0.0008)) set({ level: next });
  },
}));
