import type { Structure } from './regions';

export type FunctionGroup = 'move' | 'touch' | 'see' | 'hear' | 'think';

export interface FunctionalArea extends Structure {
  group: FunctionGroup;
  /** short name for labels on the brain */
  short: string;
  /** other names people search for */
  aka: string[];
}

export const FUNCTION_GROUPS: { id: FunctionGroup; name: string }[] = [
  { id: 'move', name: 'Moving' }, { id: 'touch', name: 'Feeling' }, { id: 'see', name: 'Seeing' },
  { id: 'hear', name: 'Hearing and language' }, { id: 'think', name: 'Thinking and choosing' },
];

const F = (id: string, group: FunctionGroup, parent: string, color: string, name: string, short: string, aka: string[], tagline: string,
  does: string[], damage: string, fact: string, connects: string[], from?: [number, number, number], medial?: boolean): FunctionalArea =>
  ({ id, group, parent, color, name, short, aka, tagline, does, damage, fact, connects, from, medial, kind: 'area', meshes: [`fn-${id}`] });

/** Same order as FUNCTIONAL in scripts/build_models.py (which has "none" first). */
export const FUNCTIONS: FunctionalArea[] = [
  F('m1', 'move', 'frontal', '#f0605a', 'Primary motor cortex (M1)', 'Motor cortex (M1)', ['m1', 'motor cortex', 'brodmann 4', 'ba4', 'movement'],
    'Sends the command that makes muscles move.',
    ['Runs down the side of the brain like a headband, just in front of the central groove.', 'Holds a map of the body: feet at the top on the inner side, then arm and hand, with the face lowest.', 'The left side moves the right half of the body, and the other way round.'],
    'Weakness or paralysis on the opposite side, worst in fine finger movements.',
    'The hands and face take up far more of it than the back and legs, because they need finer control.',
    ['premotor', 'sma', 's1', 'putamen', 'cerebellum', 'medulla'], [1, 0.45, 0.25]),
  F('premotor', 'move', 'frontal', '#ff9a5c', 'Premotor cortex', 'Premotor cortex', ['brodmann 6', 'ba6', 'motor planning', 'frontal eye field'],
    'Prepares a movement using what you see and hear.',
    ['Picks the right movement for the situation, such as shaping the hand for a cup.', 'A nearby patch, the frontal eye field, steers where you look.'],
    'Movements are strong enough but clumsy, or hard to match to a cue.',
    'Some neurons here respond both when you do something and when you watch someone else do it.',
    ['m1', 'ppc', 'cerebellum'], [1, 0.6, 0.45]),
  F('sma', 'move', 'frontal', '#ffbf6b', 'Supplementary motor area (SMA)', 'Supplementary motor area', ['sma', 'brodmann 6', 'motor planning'],
    'Lines up movements you start yourself.',
    ['Plans sequences, such as typing a word or playing a scale.', 'Helps both hands work together.', 'Becomes active before a movement you decide on yourself.'],
    'Trouble starting to move or speak. This often improves over weeks.',
    'It becomes active even when you only imagine a movement.',
    ['m1', 'premotor', 'putamen'], [1, 0.35, 0.2], true),
  F('s1', 'touch', 'parietal', '#f2c14e', 'Primary somatosensory cortex (S1)', 'Touch cortex (S1)', ['s1', 'touch', 'somatosensory', 'sensory cortex', 'brodmann 3', 'brodmann 1', 'ba3'],
    'Where touch from the body arrives.',
    ['Lies just behind the motor cortex and holds a matching map of the body.', 'Registers touch, pressure and where your limbs are.', 'Areas with sensitive skin, such as lips and fingertips, get the most space.'],
    'Numbness on the opposite side, and trouble recognising objects by touch.',
    'The map can change: practising a stringed instrument is linked to a larger area for the fingering hand.',
    ['m1', 'thalamus', 'ppc'], [1, 0.45, -0.1]),
  F('v1', 'see', 'occipital', '#5a8dff', 'V1: primary visual cortex', 'V1', ['v1', 'visual cortex', 'striate cortex', 'brodmann 17', 'ba17', 'vision', 'sight'],
    'The first stop for sight in the cortex.',
    ['Holds a map of what you see, with neighbouring points side by side.', 'The map is flipped: the right half of the view lands on the left side, and the top lands below the groove.', 'Its neurons respond to edges at particular angles.', 'The centre of your gaze gets far more space than the edges.'],
    'A blind patch in the matching part of the view, although the eyes are healthy.',
    'David Hubel and Torsten Wiesel shared a Nobel Prize in 1981 for work showing how its cells pick out edges.',
    ['thalamus', 'v2', 'mt'], [1, 0.12, -0.55], true),
  F('v2', 'see', 'occipital', '#36b3e6', 'V2: second visual area', 'V2', ['v2', 'brodmann 18', 'ba18', 'extrastriate'],
    'Joins edges into contours.',
    ['Wraps around V1 and holds its own map of the view.', 'Responds to corners, textures and borders between objects.', 'Some cells respond to edges that are not really there, as in optical illusions.'],
    'Rarely damaged alone; simple sight stays, but complex patterns are harder.',
    'It helps you see a whole shape when part of it is hidden.',
    ['v1', 'v3', 'v4', 'mt'], [1, 0.15, -0.6], true),
  F('v3', 'see', 'occipital', '#2fc9b6', 'V3: third visual area', 'V3', ['v3', 'brodmann 19', 'ba19'],
    'Helps with form in motion.',
    ['Forms the next band around V2.', 'Contributes to seeing shape, depth and motion of larger patterns.'],
    'Can blank out a quarter of the view, above or below the centre.',
    'Its exact borders and role in people are still debated.',
    ['v2', 'mt', 'v4', 'ppc'], [0.8, 0.3, -0.8]),
  F('v4', 'see', 'occipital', '#b06bf0', 'V4: colour and shape', 'V4', ['v4', 'colour', 'color', 'colour vision', 'achromatopsia'],
    'Builds stable colours and more complex shapes.',
    ['Keeps colours steady: a banana looks yellow in sun and in shade.', 'Responds to curves and outlines rather than single edges.', 'Attention strongly changes how it responds.'],
    'Damage around here can drain the world of colour, leaving shades of grey.',
    'People who lose colour this way may even dream in grey.',
    ['v2', 'lo', 'ffa'], [0.6, -0.65, -0.75]),
  F('mt', 'see', 'temporal', '#ff6fae', 'MT / V5: motion', 'MT / V5', ['mt', 'v5', 'motion', 'movement vision', 'akinetopsia'],
    'Sees movement.',
    ['Its cells respond to direction and speed.', 'Helps you follow a ball and sense your own movement.'],
    'Very rarely, loss of motion vision: the world turns into a series of still pictures.',
    'One patient could not pour tea because the liquid looked frozen in the air.',
    ['v1', 'v3', 'ppc'], [1, 0.1, -0.75]),
  F('lo', 'see', 'occipital', '#8f7bff', 'Object area (LOC)', 'Object area', ['loc', 'lateral occipital', 'object recognition'],
    'Recognises the shape of things.',
    ['Responds to whole objects much more than to scrambled pieces.', 'Treats a cup as a cup from different angles and sizes.'],
    'Seeing lines and colours but not what the object is.',
    'It also responds when you recognise a shape by touch.',
    ['v4', 'ffa', 'ppc'], [1, -0.05, -0.8]),
  F('ffa', 'see', 'temporal', '#e07be0', 'Face area (FFA)', 'Face area', ['ffa', 'fusiform face area', 'faces', 'face blindness', 'prosopagnosia'],
    'Specialises in faces.',
    ['Responds far more to faces than to most other things.', 'Helps tell one person from another. It is usually stronger on the right.'],
    'Face blindness: friends are recognised by voice or clothes, not by face.',
    'It can respond when you see a face in a cloud or a power socket.',
    ['v4', 'lo', 'amygdala', 'hippocampus'], [0.55, -0.85, -0.25]),
  F('auditory', 'hear', 'temporal', '#4fd08a', 'Auditory cortex', 'Auditory cortex', ['a1', 'hearing', 'sound', 'brodmann 41', 'ba41', 'heschl'],
    'Where sound becomes something you hear.',
    ['Its core, on a ridge called Heschl’s gyrus, hides inside the groove just above. The colour marks its visible edge.', 'Laid out by pitch, from low to high.', 'The area around it picks out patterns such as speech and melody.'],
    'Trouble telling sounds apart. Deafness needs damage on both sides.',
    'Each side hears both ears, so losing one side does not make an ear deaf.',
    ['thalamus', 'wernicke'], [1, 0.05, 0.05]),
  F('wernicke', 'hear', 'temporal', '#a3dc5a', 'Wernicke’s area', 'Wernicke’s area', ['wernicke', 'wernickes', 'language', 'speech', 'understanding speech', 'brodmann 22', 'ba22'],
    'Helps you understand speech.',
    ['Links the sound of words to their meaning, working with a wide network.', 'In most people it matters most on the left side.'],
    'Speech flows but makes little sense, and understanding is poor.',
    'Its exact borders are debated; today it is seen as part of a larger language network.',
    ['auditory', 'broca', 'supramarginal'], [1, 0.1, -0.35]),
  F('broca', 'hear', 'frontal', '#d9e05a', 'Broca’s area', 'Broca’s area', ['broca', 'brocas', 'language', 'speech', 'speaking', 'brodmann 44', 'brodmann 45', 'ba44'],
    'Helps you put speech together.',
    ['Prepares the sequence of sounds and handles grammar.', 'In most people it matters most on the left side.'],
    'Slow, effortful speech, with understanding mostly kept.',
    'Named after Paul Broca, whose patient in 1861 could say only "tan".',
    ['wernicke', 'premotor', 'm1'], [1, 0.05, 0.55]),
  F('pfc', 'think', 'frontal', '#7f8cff', 'Prefrontal cortex', 'Prefrontal cortex', ['pfc', 'dlpfc', 'planning', 'working memory', 'executive function', 'brodmann 9', 'brodmann 46'],
    'Plans, holds thoughts and resists impulses.',
    ['Keeps information in mind while you use it.', 'Weighs options, switches between tasks and holds back impulses.'],
    'Poor planning, distractibility or a changed personality.',
    'It is among the last parts of the brain to mature, well into your twenties.',
    ['ofc', 'caudate', 'thalamus', 'ppc'], [0.8, 0.3, 0.9]),
  F('ofc', 'think', 'frontal', '#5fb0c9', 'Orbitofrontal cortex', 'Orbitofrontal cortex', ['ofc', 'value', 'decision', 'reward'],
    'Judges what is worth wanting.',
    ['Sits just above the eyes.', 'Compares the value of options and learns when a choice stops paying off.'],
    'Risky or socially awkward choices, although intelligence is kept.',
    'Phineas Gage, who survived an iron rod through this region in 1848, was described as a changed man.',
    ['pfc', 'amygdala', 'accumbens'], [0.7, -0.35, 1]),
  F('ppc', 'think', 'parietal', '#4aa7a0', 'Posterior parietal cortex', 'Space and reach', ['ppc', 'spatial', 'attention', 'where stream', 'brodmann 7'],
    'Works out where things are and how to reach them.',
    ['End point of the "where" stream from the visual areas.', 'Combines sight, touch and body position to guide your hand and eyes.'],
    'Misreaching, or ignoring one side of space.',
    'With damage on the right side, some people leave the food on the left half of the plate.',
    ['mt', 's1', 'premotor'], [0.8, 0.75, -0.7]),
];

export const functionsIn = (g: FunctionGroup) => FUNCTIONS.filter((f) => f.group === g);
export const isFunction = (id: string) => FUNCTIONS.some((f) => f.id === id);

export const BORDERS_NOTE = 'Typical positions. Real borders differ from person to person, and those of V2, V3, V4, MT and the object and face areas are approximate here.';
