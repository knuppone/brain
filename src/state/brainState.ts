import { create } from 'zustand';
import type { ClipAxis, Granularity, Look } from '../scene/BrainModel';

interface BrainState {
  look: Look;
  granularity: Granularity;
  hidden: string[];
  isolated: string | null;
  highlight: string[];
  labels: boolean;
  cortexOpacity: number;
  showLeft: boolean;
  showRight: boolean;
  explode: number;
  clipAxis: ClipAxis;
  clipPos: number;
  set: (p: Partial<BrainState>) => void;
}

export const useBrain = create<BrainState>((set) => ({
  look: 'natural',
  granularity: 'lobes',
  hidden: [],
  isolated: null,
  highlight: [],
  labels: true,
  cortexOpacity: 1,
  showLeft: true,
  showRight: true,
  explode: 0,
  clipAxis: 'none',
  clipPos: 0,
  set: (p) => set(p),
}));
