import { create } from 'zustand';
import type { ClipAxis, Granularity, Look } from '../scene/BrainModel';

export type ViewPreset = 'left' | 'right' | 'front' | 'back' | 'top' | 'bottom' | 'inside' | 'home' | 'v1lh' | 'v1rh';

interface BrainState {
  /** how the cortex is painted at rest */
  look: Look;
  /** which level of the atlas a click picks; follows `look` and the selection */
  granularity: Granularity;
  /** structure ids removed from view */
  hidden: string[];
  /** when set, only this structure is shown */
  isolated: string | null;
  /** structures lit up together, in addition to the selection (scenarios, find-it feedback) */
  highlight: string[];
  /** structure hovered in the interface (a tree row, a chip), mirrored onto the 3D brain */
  uiHover: string | null;
  /** name callouts on the brain */
  labels: boolean;
  /** structures coloured in place, without fading the rest (body map) */
  paint: string[];
  /** glowing points on the cortex: x, y, z, radius in scene cm */
  spots: { at: [number, number, number]; r: number }[];
  spotColor: string;
  cortexOpacity: number;
  showLeft: boolean;
  showRight: boolean;
  explode: number;
  clipAxis: ClipAxis;
  clipPos: number;
  /** a one-click camera view; `n` changes on every request so repeats still fire */
  viewPreset: { name: ViewPreset; n: number } | null;
  /** everyday scenario being played */
  scenario: { id: string; step: number; playing: boolean } | null;
  /** hands-on lab that is open: how you see, or your body on the brain */
  lab: 'see' | 'body' | null;
  /** find-it round in progress: names are hidden and clicks pick lobes or areas */
  quizzing: Granularity | null;
  /** Brain panel tab */
  tab: 'explore' | 'action';
  set: (p: Partial<BrainState>) => void;
  view: (name: ViewPreset) => void;
  toggleHidden: (id: string) => void;
}

export const useBrain = create<BrainState>((set, get) => ({
  look: 'natural',
  granularity: 'lobes',
  hidden: [],
  isolated: null,
  highlight: [],
  uiHover: null,
  labels: true,
  paint: [],
  spots: [],
  spotColor: '#fff3c4',
  cortexOpacity: 1,
  showLeft: true,
  showRight: true,
  explode: 0,
  clipAxis: 'none',
  clipPos: 0,
  viewPreset: null,
  scenario: null,
  lab: null,
  quizzing: null,
  tab: 'explore',
  set: (p) => set(p),
  view: (name) => set({ viewPreset: { name, n: (get().viewPreset?.n ?? 0) + 1 } }),
  toggleHidden: (id) => set((s) => ({ hidden: s.hidden.includes(id) ? s.hidden.filter((h) => h !== id) : [...s.hidden, id] })),
}));

/**
 * A feature can take over clicks on the brain (the find-it challenge does): while `handler`
 * is set, each click is offered to it first, and returning true swallows the click.
 */
export const brainPick: { handler: ((id: string | null, point?: { x: number; y: number; z: number }) => boolean) | null } = { handler: null };

/** live camera orientation of the Brain level, for interface widgets that mirror it */
export const brainCamera = { quaternion: { x: 0, y: 0, z: 0, w: 1 }, active: false };

/** the loaded brain, for features outside the 3D scene that need points on its surface */
export const brainModel: { current: import('../scene/BrainModel').BrainModel | null } = { current: null };
