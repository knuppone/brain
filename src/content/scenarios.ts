export interface ScenarioStep {
  title: string;
  text: string;
  /** structure ids that light up */
  regions: string[];
}
export interface Scenario {
  id: string;
  name: string;
  line: string;
  color: string;
  /** SVG path drawn in a 24×24 box */
  icon: string;
  steps: ScenarioStep[];
  /** matching pathway on the Systems level */
  pathway?: string;
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'wiggle', name: 'Move your right hand', line: 'From idea to muscle', color: '#f0605a', pathway: 'movement',
    icon: 'M7 11V6a1.5 1.5 0 0 1 3 0v4V4.5a1.5 1.5 0 0 1 3 0V10V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6c-3 0-4-2-6-6-1-2 1.5-3 3-1z',
    steps: [
      { title: 'Decide to move', text: 'The supplementary motor area lines up a movement you start yourself.', regions: ['sma', 'pfc'] },
      { title: 'Shape the plan', text: 'The premotor cortex chooses which movement fits the situation.', regions: ['premotor'] },
      { title: 'Let it go', text: 'The basal ganglia, by way of the thalamus, release this movement and hold back others.', regions: ['putamen', 'pallidum', 'thalamus'] },
      { title: 'Send the command', text: 'The hand area of the left motor cortex fires. Its signals cross to the right side low in the medulla.', regions: ['m1', 'medulla'] },
      { title: 'Feel it happen', text: 'The touch cortex reports what the hand is doing, and the cerebellum corrects the path.', regions: ['s1', 'cerebellum'] },
    ],
  },
  {
    id: 'read', name: 'Read a word aloud', line: 'From ink to voice in under a second', color: '#6fb1ff', pathway: 'hearing',
    icon: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v13c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v13',
    steps: [
      { title: 'See the shapes', text: 'The visual cortex at the back of the brain picks out lines and edges.', regions: ['pericalcarine', 'lateraloccipital'] },
      { title: 'Recognise letters', text: 'A patch of the left fusiform gyrus, trained by years of reading, sees a word instead of shapes.', regions: ['fusiform'] },
      { title: 'Find the meaning', text: 'Temporal and parietal areas connect the word to its sound and to what it means.', regions: ['middletemporal', 'supramarginal', 'superiortemporal'] },
      { title: 'Plan the speech', text: "Broca's area arranges the sounds into a sequence of mouth movements.", regions: ['parsopercularis', 'parstriangularis'] },
      { title: 'Say it', text: 'The motor cortex drives lips, tongue and larynx, while the cerebellum keeps the timing smooth.', regions: ['precentral', 'cerebellum'] },
    ],
  },
  {
    id: 'catch', name: 'Catch a ball', line: 'Predict, move, correct', color: '#5fd6a0', pathway: 'movement',
    icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5 6c4 3 4 9 0 12M19 6c-4 3-4 9 0 12',
    steps: [
      { title: 'Spot it moving', text: 'Visual areas register the ball and how fast it is coming.', regions: ['pericalcarine', 'middletemporal'] },
      { title: 'Work out where', text: 'The parietal lobe turns the picture into a place your hand can reach.', regions: ['superiorparietal', 'inferiorparietal'] },
      { title: 'Choose the move', text: 'Premotor areas prepare the reach and the basal ganglia let it go ahead.', regions: ['caudalmiddlefrontal', 'putamen', 'pallidum'] },
      { title: 'Go', text: 'The motor cortex sends the command down the brainstem to the spinal cord.', regions: ['precentral', 'medulla'] },
      { title: 'Correct in flight', text: 'The cerebellum compares plan with result and adjusts while your hand is still moving.', regions: ['cerebellum', 'postcentral'] },
    ],
  },
  {
    id: 'face', name: 'Recognise a friend', line: 'A face becomes a person', color: '#c39bff', pathway: 'vision',
    icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10v.5M15 10v.5M8 14.5c1.5 2 6.5 2 8 0',
    steps: [
      { title: 'See a face', text: 'Early visual areas handle light, contrast and outline.', regions: ['pericalcarine', 'lateraloccipital'] },
      { title: 'This is a face', text: 'The fusiform gyrus responds strongly to faces and tells one from another.', regions: ['fusiform'] },
      { title: 'Read the expression', text: 'The superior temporal sulcus follows gaze and expression.', regions: ['bankssts', 'superiortemporal'] },
      { title: 'Know who it is', text: 'The temporal pole links the face to a name and everything you know about them.', regions: ['temporalpole', 'hippocampus'] },
      { title: 'Feel something', text: 'The amygdala and the prefrontal cortex add the warmth of seeing a friend.', regions: ['amygdala', 'medialorbitofrontal'] },
    ],
  },
  {
    id: 'memory', name: 'Form a memory', line: 'How today becomes yesterday', color: '#ffb86b', pathway: 'memory',
    icon: 'M6 4h12v16l-6-4-6 4z',
    steps: [
      { title: 'Live the moment', text: 'Sights, sounds and touch are each processed in their own part of the cortex.', regions: ['lateraloccipital', 'superiortemporal', 'postcentral'] },
      { title: 'Pay attention', text: 'The prefrontal cortex holds on to what matters.', regions: ['rostralmiddlefrontal'] },
      { title: 'Bring it together', text: 'The strands meet in the entorhinal cortex, the gateway to the hippocampus.', regions: ['entorhinal', 'parahippocampal'] },
      { title: 'Bind it', text: 'The hippocampus ties them into one event. The amygdala marks it if it was emotional.', regions: ['hippocampus', 'amygdala'] },
      { title: 'Store it', text: 'Over days, helped by sleep, the memory comes to rely more on the cortex itself.', regions: ['posteriorcingulate', 'precuneus', 'middletemporal'] },
    ],
  },
  {
    id: 'scare', name: 'A sudden scare', line: 'Your body moves before you know why', color: '#ff7a8a', pathway: 'fear',
    icon: 'M13 2L5 14h6l-1 8 8-12h-6z',
    steps: [
      { title: 'Something moved', text: 'The thalamus passes on a rough first signal.', regions: ['thalamus'] },
      { title: 'Alarm', text: 'The amygdala reacts to the possible threat.', regions: ['amygdala'] },
      { title: 'Body on alert', text: 'The hypothalamus and brainstem raise your heart rate and tense your muscles.', regions: ['hypothalamus', 'midbrain', 'pons'] },
      { title: 'Take a proper look', text: 'The visual cortex finishes the detailed picture: it was only a branch.', regions: ['pericalcarine', 'inferiortemporal'] },
      { title: 'Calm down', text: 'The prefrontal cortex quiets the amygdala.', regions: ['medialorbitofrontal', 'rostralanteriorcingulate'] },
    ],
  },
  {
    id: 'cup', name: 'Reach for a cup', line: 'A small act, half the brain', color: '#4fd0d6', pathway: 'movement',
    icon: 'M5 8h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h2a2 2 0 0 1 0 5h-2',
    steps: [
      { title: 'Decide', text: 'The prefrontal cortex sets the goal: coffee.', regions: ['rostralmiddlefrontal', 'superiorfrontal'] },
      { title: 'Locate the cup', text: 'The parietal lobe maps where it is relative to your hand.', regions: ['superiorparietal'] },
      { title: 'Release the brake', text: 'The basal ganglia allow this movement and hold back others.', regions: ['caudate', 'putamen', 'pallidum', 'thalamus'] },
      { title: 'Move the arm', text: 'The motor cortex fires; the cerebellum smooths the path.', regions: ['precentral', 'cerebellum'] },
      { title: 'Feel the grip', text: 'The somatosensory cortex reports warmth and pressure so you hold on just enough.', regions: ['postcentral'] },
    ],
  },
  {
    id: 'name', name: 'Hear your name', line: 'Picked out of a noisy room', color: '#f2d15c', pathway: 'hearing',
    icon: 'M7 10a5 5 0 0 1 10 0c0 4-4 4-4 8a2.5 2.5 0 0 1-5 .5M10 10a2 2 0 0 1 4 0',
    steps: [
      { title: 'Sound arrives', text: 'Signals from the ears climb through the brainstem to the thalamus.', regions: ['pons', 'midbrain', 'thalamus'] },
      { title: 'Hear it', text: "Heschl's gyrus, hidden inside the lateral fissure, is the first cortical stop for sound.", regions: ['transversetemporal'] },
      { title: 'It is a word', text: "Wernicke's area recognises speech.", regions: ['superiortemporal', 'supramarginal'] },
      { title: 'It is me', text: 'The insula and cingulate cortex flag it as important and pull your attention over.', regions: ['insula', 'caudalanteriorcingulate'] },
      { title: 'Turn round', text: 'The frontal eye fields steer your gaze towards the voice.', regions: ['caudalmiddlefrontal', 'precentral'] },
    ],
  },
  {
    id: 'choose', name: 'Decide what to eat', line: 'Hunger meets self-control', color: '#ff9f6b', pathway: 'dopamine',
    icon: 'M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 3c-2 2-3 5-2 9h2v9',
    steps: [
      { title: 'Feel hungry', text: 'The hypothalamus tracks your energy; the insula makes hunger something you feel.', regions: ['hypothalamus', 'insula'] },
      { title: 'See the options', text: 'The visual system identifies the cake and the apple.', regions: ['inferiortemporal', 'lateraloccipital'] },
      { title: 'Weigh them', text: 'The orbitofrontal cortex gives each a value based on experience.', regions: ['lateralorbitofrontal', 'medialorbitofrontal'] },
      { title: 'Want one', text: 'Dopamine from the midbrain reaches the nucleus accumbens and adds the pull.', regions: ['midbrain', 'accumbens'] },
      { title: 'Choose', text: 'The prefrontal cortex can side with your longer-term plans, or not.', regions: ['rostralmiddlefrontal', 'caudalanteriorcingulate'] },
    ],
  },
];
