export interface FindItQuestion { tier: 1 | 2 | 3; ask: string; answer: string }

/** answers are structure ids; tier 1 = lobes and big parts, 2 = functional areas, 3 = deep structures */
export const FIND_IT: FindItQuestion[] = [
  { tier: 1, ask: 'plans, decides and controls impulses', answer: 'frontal' },
  { tier: 1, ask: 'turns signals from your eyes into sight', answer: 'occipital' },
  { tier: 1, ask: 'hears sounds and understands speech', answer: 'temporal' },
  { tier: 1, ask: 'feels touch and maps the space around you', answer: 'parietal' },
  { tier: 1, ask: 'fine-tunes movement and holds most of your neurons', answer: 'cerebellum' },
  { tier: 1, ask: 'keeps you breathing without being asked', answer: 'medulla' },
  { tier: 2, ask: 'sends the final command to your muscles', answer: 'm1' },
  { tier: 2, ask: 'receives touch from the skin', answer: 's1' },
  { tier: 2, ask: 'plans, holds thoughts and resists impulses', answer: 'pfc' },
  { tier: 2, ask: 'puts speech together (named after Paul Broca)', answer: 'broca' },
  { tier: 2, ask: 'turns sound into something you hear', answer: 'auditory' },
  { tier: 2, ask: 'prepares a movement using what you see and hear', answer: 'premotor' },
  { tier: 2, ask: 'works out where things are and how to reach them', answer: 'ppc' },
  { tier: 3, ask: 'forms new memories', answer: 'hippocampus' },
  { tier: 3, ask: 'raises the alarm when something looks dangerous', answer: 'amygdala' },
  { tier: 3, ask: 'relays almost every sense to the cortex', answer: 'thalamus' },
  { tier: 3, ask: 'stores well-practised movement routines', answer: 'putamen' },
];
