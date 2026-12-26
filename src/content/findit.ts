export interface FindItQuestion { tier: 1 | 2 | 3; ask: string; answer: string }

/** answers are structure ids; tier 1 = lobes and big parts, 2 = areas, 3 = deep structures */
export const FIND_IT: FindItQuestion[] = [
  { tier: 1, ask: 'plans, decides and controls impulses', answer: 'frontal' },
  { tier: 1, ask: 'turns signals from your eyes into sight', answer: 'occipital' },
  { tier: 1, ask: 'hears sounds and understands speech', answer: 'temporal' },
  { tier: 1, ask: 'feels touch and maps the space around you', answer: 'parietal' },
  { tier: 1, ask: 'fine-tunes movement and holds most of your neurons', answer: 'cerebellum' },
  { tier: 1, ask: 'keeps you breathing without being asked', answer: 'medulla' },
  { tier: 2, ask: 'sends the final command to your muscles', answer: 'precentral' },
  { tier: 2, ask: 'receives touch from the skin', answer: 'postcentral' },
  { tier: 2, ask: "helps you understand speech (Wernicke's area is here)", answer: 'superiortemporal' },
  { tier: 2, ask: 'holds information in mind while you reason', answer: 'rostralmiddlefrontal' },
  { tier: 2, ask: "plans speech (part of Broca's area)", answer: 'parsopercularis' },
  { tier: 2, ask: 'guides your hand through space, high on the back of the parietal lobe', answer: 'superiorparietal' },
  { tier: 3, ask: 'forms new memories', answer: 'hippocampus' },
  { tier: 3, ask: 'raises the alarm when something looks dangerous', answer: 'amygdala' },
  { tier: 3, ask: 'relays almost every sense to the cortex', answer: 'thalamus' },
  { tier: 3, ask: 'stores well-practised movement routines', answer: 'putamen' },
];
