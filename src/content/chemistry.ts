import { all, type Chem, type Effect, type Levels } from '../sim/chemistry';

export const CHEM_INFO: Record<Chem, { name: string; short: string; color: string; page: string; more: string; less: string }> = {
  da: { name: 'Dopamine', short: 'DA', color: '#ffc247', page: 'dopamine',
    more: 'Wanting, energy and movement go up. Too much brings restlessness, impulsive choices and, at the extreme, false beliefs or voices.',
    less: 'Starting anything gets harder: movement slows, motivation fades and focus slips. In Parkinson’s disease the movement supply is lost.' },
  ser: { name: 'Serotonin', short: '5-HT', color: '#ff5fa8', page: 'serotonin',
    more: 'Patience grows and appetite tends to fall. Raising it quickly can cause nausea or restlessness first. It is not a simple happiness dial.',
    less: 'Waiting and holding back get harder, and sleep and appetite can shift. Low serotonin alone does not explain depression.' },
  ne: { name: 'Noradrenaline', short: 'NA', color: '#58a6ff', page: 'noradrenaline',
    more: 'Alertness jumps and attention locks on. Beyond a point, focus breaks up and it feels like stress.',
    less: 'Drowsy and easily missing things. It falls almost silent in dreaming sleep.' },
  ach: { name: 'Acetylcholine', short: 'ACh', color: '#5fdc8c', page: 'acetylcholine',
    more: 'Attention to detail and new learning improve. Too much in the striatum works against dopamine and can add tremor.',
    less: 'New memories stick poorly and attention drifts. These cells are hit early in Alzheimer’s disease.' },
  his: { name: 'Histamine', short: 'HA', color: '#ff9557', page: 'histamine',
    more: 'Keeps you awake.',
    less: 'Makes you sleepy. Older allergy pills do this because they block histamine in the brain too.' },
  glu: { name: 'Glutamate', short: 'Glu', color: '#c9b6ff', page: 'fast',
    more: 'More signals everywhere and more learning, up to a point. Far too much can cause seizures and harm cells.',
    less: 'The whole network goes quiet: thinking, learning and awareness fade.' },
  gaba: { name: 'GABA', short: 'GABA', color: '#4fd0d6', page: 'fast',
    more: 'Calm, then drowsy, then unsteady and forgetful. Alcohol and sedatives push this way.',
    less: 'The brakes come off: tension, sleeplessness and, if very low, seizures.' },
};

/** words for each part of the scale, from far below to far above normal */
export const EFFECT_INFO: Record<Effect, { name: string; words: [string, string, string, string, string]; best: 'middle' | 'high' }> = {
  alert: { name: 'Alertness', words: ['asleep', 'drowsy', 'awake', 'wired', 'on edge'], best: 'middle' },
  focus: { name: 'Focus', words: ['scattered', 'patchy', 'steady', 'sharp', 'sharp'], best: 'high' },
  drive: { name: 'Drive', words: ['hard to start', 'low', 'normal', 'eager', 'compulsive'], best: 'middle' },
  move: { name: 'Movement', words: ['stiff and slow', 'slow', 'smooth', 'restless', 'jerky'], best: 'middle' },
  learn: { name: 'New learning', words: ['very poor', 'weak', 'normal', 'strong', 'strong'], best: 'high' },
  calm: { name: 'Calm', words: ['anxious', 'tense', 'settled', 'relaxed', 'sedated'], best: 'middle' },
  patience: { name: 'Patience', words: ['impulsive', 'hasty', 'normal', 'patient', 'patient'], best: 'high' },
  activity: { name: 'Overall activity', words: ['barely active', 'quiet', 'balanced', 'overexcited', 'seizure risk'], best: 'middle' },
};
export const band = (v: number) => (v < 0.45 ? 0 : v < 0.82 ? 1 : v <= 1.2 ? 2 : v <= 1.6 ? 3 : 4);

/** which mixer slider belongs to which chemical system */
export const CHEM_FOR: Record<string, Chem> = { dopamine: 'da', serotonin: 'ser', noradrenaline: 'ne', acetylcholine: 'ach', histamine: 'his', fast: 'glu' };

export interface Mix { id: string; name: string; set: Levels; note: string }
const m = (id: string, name: string, p: Partial<Levels>, note: string): Mix => ({ id, name, set: { ...all(1), ...p }, note });
export const MIXES: Mix[] = [
  m('day', 'Ordinary day', {}, 'Everything in balance. Move one slider and watch the others answer.'),
  m('coffee', 'Coffee', { ne: 1.25, da: 1.12, ach: 1.15, his: 1.15, glu: 1.08 }, 'Caffeine blocks adenosine, the chemical that builds up sleepiness. With that brake gone, the wake-up chemicals rise.'),
  m('stress', 'Sudden stress', { ne: 1.8, da: 1.2, glu: 1.25 }, 'Noradrenaline surges: wide awake, but focus breaks up. Hormones such as cortisol also act and are not shown.'),
  m('sleep', 'Deep sleep', { ne: 0.3, ser: 0.4, his: 0.15, ach: 0.35, da: 0.8, gaba: 1.35 }, 'GABA cells switch off the wake-up chemicals.'),
  m('dream', 'Dreaming', { ne: 0.05, ser: 0.08, his: 0.05, ach: 1.5, glu: 1.05 }, 'Acetylcholine is high while noradrenaline, serotonin and histamine are nearly silent. That may be one reason dreams fade so fast.'),
  m('parkinson', 'Parkinson’s disease', { da: 0.25 }, 'Dopamine cells are lost. Movement stiffens, and acetylcholine, no longer held back, makes it worse. Now raise dopamine: that is the idea behind L-DOPA.'),
  m('stimulant', 'ADHD medicine', { da: 1.25, ne: 1.25 }, 'Stimulants such as methylphenidate slow the clean-up of dopamine and noradrenaline. The model shows an average brain; in ADHD the starting point is thought to differ, which is why they can help.'),
  m('ssri', 'SSRI', { ser: 1.35 }, 'Serotonin rises within hours, yet mood usually takes weeks to improve. Press “Let weeks pass”: the serotonin cells’ own brake loosens and the effect grows. That is one leading explanation for the delay.'),
  m('alcohol', 'Alcohol', { gaba: 1.6, glu: 0.75, da: 1.25 }, 'Strengthens GABA and weakens glutamate: relaxed, then clumsy and forgetful. Let weeks pass, then go back to an ordinary day to see why sudden withdrawal is dangerous.'),
];

export const MIX_NOTE = 'A teaching model. The directions of the links are well supported; their strengths are chosen for clarity. Real effects depend on the place in the brain, the receptor, the dose and the person. Not medical advice.';
