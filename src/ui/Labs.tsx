import { useEffect } from 'react';
import { useBrain } from '../state/brainState';
import { useCore } from '../state/store';
import { BodyMap } from './BodyMap';
import { VisionLab } from './VisionLab';

const CLEAN = { highlight: [], paint: [], spots: [], showLeft: true, showRight: true };

export function openLab(lab: 'see' | 'body') {
  useCore.getState().select('brain', null);
  // on a phone the lab takes the place of the info sheet
  if (window.innerWidth <= 860) useCore.getState().set({ panelOpen: false });
  useBrain.getState().set({ ...CLEAN, scenario: null, hidden: [], isolated: null, explode: 0, clipAxis: 'none', cortexOpacity: 1, lab });
}

export function closeLab(home = true) {
  useBrain.getState().set({ ...CLEAN, lab: null });
  if (home) useBrain.getState().view('home');
}

export function Labs() {
  const lab = useBrain((b) => b.lab);
  useEffect(() => useCore.subscribe((n, p) => {
    if (!useBrain.getState().lab) return;
    // choosing something else, or starting the tour, closes the lab
    if ((n.selection.brain && n.selection.brain !== p.selection.brain) || (n.tourStep !== null && p.tourStep === null)) closeLab(false);
  }), []);
  // leaving the level leaves nothing behind
  useEffect(() => () => { if (useBrain.getState().lab) useBrain.getState().set({ ...CLEAN, lab: null }); }, []);
  useEffect(() => { document.querySelector('.app')?.classList.toggle('lab-open', !!lab); }, [lab]);
  return lab === 'see' ? <VisionLab /> : lab === 'body' ? <BodyMap /> : null;
}
