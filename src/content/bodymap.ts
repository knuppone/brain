export interface BodyPart {
  id: string;
  name: string;
  /** typical spot on the left motor and touch strips, MNI millimetres (x is mirrored for the right) */
  m1: [number, number, number];
  s1: [number, number, number];
  /** size of its patch, relative; drives the glow and the "seen by the brain" figure */
  share: number;
  note: string;
}

/** from the inner top edge of the strip down to its lower end */
export const BODY: BodyPart[] = [
  { id: 'foot', name: 'Foot and toes', m1: [-6, -26, 66], s1: [-6, -40, 66], share: 0.8, note: 'On the inner face of the brain, where the two halves meet.' },
  { id: 'leg', name: 'Leg', m1: [-13, -27, 74], s1: [-15, -39, 73], share: 0.7, note: 'A large part of the body with a small patch: legs need strength more than precision.' },
  { id: 'trunk', name: 'Back and belly', m1: [-22, -24, 70], s1: [-24, -37, 68], share: 0.5, note: 'The smallest patch of all for its size.' },
  { id: 'arm', name: 'Arm', m1: [-30, -21, 65], s1: [-33, -34, 62], share: 0.7, note: 'Shoulder and elbow sit between trunk and hand.' },
  { id: 'hand', name: 'Hand and fingers', m1: [-39, -16, 56], s1: [-46, -27, 54], share: 1.5, note: 'One of the biggest patches. Each finger can be moved and felt on its own.' },
  { id: 'face', name: 'Eyes and face', m1: [-50, -7, 43], s1: [-55, -18, 41], share: 1.05, note: 'Fine control for expression. The forehead is unusual: both sides of the brain move it.' },
  { id: 'lips', name: 'Lips', m1: [-54, -4, 31], s1: [-59, -14, 30], share: 1.2, note: 'Among the most sensitive skin you have, and essential for speech.' },
  { id: 'tongue', name: 'Tongue and throat', m1: [-57, -2, 18], s1: [-61, -12, 18], share: 1.1, note: 'At the lower end of the strip, close to Broca’s area.' },
];

export const BODY_NOTE = 'Simplified: the real map overlaps and is patchier than this, and it changes with practice.';
