/**
 * A small teaching model of how the brain's main transmitters influence each other.
 * 1 = an ordinary waking day. The directions of the links follow textbook pharmacology; their
 * strengths are chosen so the effects are easy to see. It is not a prediction for any person.
 */
export type Chem = 'da' | 'ser' | 'ne' | 'ach' | 'his' | 'glu' | 'gaba';
export const CHEMS: Chem[] = ['da', 'ser', 'ne', 'ach', 'his', 'glu', 'gaba'];
export type Levels = Record<Chem, number>;

export const all = (v: number): Levels => Object.fromEntries(CHEMS.map((c) => [c, v])) as Levels;

export interface Link { from: Chem; to: Chem; w: number; why: string }
export const LINKS: Link[] = [
  { from: 'glu', to: 'da', w: 0.18, why: 'Glutamate from the cortex excites dopamine cells in the midbrain.' },
  { from: 'glu', to: 'ne', w: 0.18, why: 'Glutamate excites the locus coeruleus, the source of noradrenaline.' },
  { from: 'glu', to: 'ach', w: 0.12, why: 'Glutamate excites the acetylcholine cells of the basal forebrain.' },
  { from: 'glu', to: 'gaba', w: 0.22, why: 'Excitation also drives the inhibitory cells that rein it in.' },
  { from: 'gaba', to: 'glu', w: -0.3, why: 'GABA cells hold back the excitatory cells around them.' },
  { from: 'gaba', to: 'da', w: -0.2, why: 'GABA cells act as a brake on dopamine cells.' },
  { from: 'gaba', to: 'ser', w: -0.18, why: 'GABA cells act as a brake on serotonin cells.' },
  { from: 'gaba', to: 'ne', w: -0.25, why: 'GABA quietens the locus coeruleus, as it does in sleep.' },
  { from: 'gaba', to: 'his', w: -0.28, why: 'Sleep-promoting GABA cells switch off the histamine cells.' },
  { from: 'ser', to: 'da', w: -0.22, why: 'Serotonin, acting on 5-HT2C receptors, holds back dopamine release.' },
  { from: 'ser', to: 'ne', w: -0.1, why: 'Serotonin gently holds back noradrenaline cells.' },
  { from: 'ne', to: 'ser', w: 0.2, why: 'Noradrenaline keeps serotonin cells firing.' },
  { from: 'ne', to: 'da', w: 0.1, why: 'Noradrenaline gives dopamine cells a small push.' },
  { from: 'da', to: 'ach', w: -0.2, why: 'In the striatum, dopamine holds back acetylcholine cells. The two balance each other.' },
  { from: 'ach', to: 'da', w: 0.15, why: 'Acetylcholine excites dopamine cells. Nicotine uses the same route.' },
  { from: 'his', to: 'ach', w: 0.12, why: 'Histamine excites the acetylcholine cells of the basal forebrain.' },
  { from: 'his', to: 'ne', w: 0.08, why: 'Histamine supports the other wakefulness chemicals.' },
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** what the receivers notice: the amount released times how sensitive they currently are */
export function signal(level: Levels, sens: Levels): Levels {
  return Object.fromEntries(CHEMS.map((c) => [c, level[c] * sens[c]])) as Levels;
}

/** where one chemical is heading, given your setting and the push of all the others */
export function target(c: Chem, supply: Levels, sig: Levels): number {
  let push = 1;
  for (const l of LINKS) if (l.to === c) push += l.w * (sig[l.from] - 1);
  // cells also listen to their own output and slow down when there is plenty
  push -= 0.12 * (sig[c] - 1);
  return clamp(supply[c] * clamp(push, 0.1, 2), 0, 2.4);
}

export function step(level: Levels, supply: Levels, sens: Levels, dt: number): Levels {
  const sig = signal(level, sens), k = 1 - Math.exp(-dt * 2.2);
  return Object.fromEntries(CHEMS.map((c) => [c, level[c] + (target(c, supply, sig) - level[c]) * k])) as Levels;
}

/** run until everything has settled */
export function settle(supply: Levels, sens: Levels = all(1), from: Levels = all(1)): Levels {
  let l = from;
  for (let i = 0; i < 160; i++) l = step(l, supply, sens, 0.1);
  return l;
}

/**
 * Serotonin cells carry a brake that senses their own output (5-HT1A autoreceptors). Weeks of extra
 * serotonin loosen it, so the same push releases more. `gain` is 1 normally, about 1.9 after that.
 */
export const loosen = (supply: Levels, gain: number): Levels => ({ ...supply, ser: supply.ser > 1 ? Math.min(2.2, 1 + (supply.ser - 1) * gain) : supply.ser });

/** weeks of too much make receivers less sensitive; weeks of too little make them more so */
export function adapt(level: Levels): Levels {
  return Object.fromEntries(CHEMS.map((c) => [c, clamp(Math.pow(Math.max(level[c], 0.05), c === 'ser' ? -0.2 : -0.5), 0.65, 1.5)])) as Levels;
}

export type Effect = 'alert' | 'focus' | 'drive' | 'move' | 'learn' | 'calm' | 'patience' | 'activity';
export const EFFECTS: Effect[] = ['alert', 'focus', 'drive', 'move', 'learn', 'calm', 'patience', 'activity'];

/** best at the middle, worse with too little or too much */
const hill = (x: number) => Math.pow(x * Math.exp(1 - x), 2);

/** 1 = ordinary, 0 = far below, 2 = far above */
export function effect(e: Effect, s: Levels): number {
  const d = (c: Chem) => s[c] - 1;
  const v = {
    alert: () => 1 + 0.35 * d('ne') + 0.35 * d('his') + 0.2 * d('ach') + 0.2 * d('da') - 0.45 * d('gaba') + 0.15 * d('glu'),
    focus: () => 0.4 * hill(s.da) + 0.4 * hill(s.ne) + 0.2 * Math.min(s.ach, 1.3) - 0.3 * Math.max(0, d('gaba')),
    drive: () => 1 + 0.7 * d('da') + 0.15 * d('ne'),
    move: () => 1 + 0.8 * d('da') - 0.3 * d('ach') - 0.25 * d('gaba'),
    learn: () => 1 + 0.35 * d('ach') + 0.35 * d('glu') + 0.2 * d('da') - 0.35 * d('gaba') - 0.9 * Math.max(0, s.glu / Math.max(s.gaba, 0.1) - 1.6),
    calm: () => 1 + 0.45 * d('gaba') + 0.2 * d('ser') - 0.45 * d('ne') - 0.25 * d('glu'),
    patience: () => 1 + 0.55 * d('ser') - 0.2 * d('da') - 0.1 * d('ne'),
    activity: () => 1 + 0.75 * Math.log2(Math.max(s.glu, 0.05) / Math.max(s.gaba, 0.05)),
  }[e]();
  return clamp(v, 0, 2);
}

/** how much each chemical contributes to an effect: what would change if only that one went back to normal */
export function reasons(e: Effect, s: Levels): { chem: Chem; by: number }[] {
  const now = effect(e, s);
  return CHEMS.map((chem) => ({ chem, by: now - effect(e, { ...s, [chem]: 1 }) })).filter((r) => Math.abs(r.by) > 0.035).sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
}
