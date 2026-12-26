import { useEffect, useRef } from 'react';
import { Quaternion, Vector3 } from 'three';
import { brainCamera, useBrain, type ViewPreset } from '../state/brainState';

const AXES: { name: ViewPreset; label: string; dir: [number, number, number] }[] = [
  { name: 'front', label: 'Front', dir: [0, 0, 1] }, { name: 'back', label: 'Back', dir: [0, 0, -1] },
  { name: 'left', label: 'Left', dir: [1, 0, 0] }, { name: 'right', label: 'Right', dir: [-1, 0, 0] },
  { name: 'top', label: 'Top', dir: [0, 1, 0] }, { name: 'bottom', label: 'Below', dir: [0, -1, 0] },
];

/** a little globe that turns with the brain; press a side to look from there */
export function ViewWidget() {
  // the bar below can wrap onto two lines: stay clear of it
  useEffect(() => {
    const dock = document.querySelector<HTMLElement>('.dock-inner'), app = document.querySelector<HTMLElement>('.app');
    if (!dock || !app) return;
    const watch = new ResizeObserver(() => app.style.setProperty('--dock-h', `${dock.offsetHeight}px`));
    watch.observe(dock);
    return () => watch.disconnect();
  }, []);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const view = useBrain((b) => b.view);
  useEffect(() => {
    let raf = 0;
    const q = new Quaternion(), v = new Vector3();
    const tick = () => {
      const c = brainCamera.quaternion;
      q.set(c.x, c.y, c.z, c.w).invert();
      AXES.forEach((a, i) => {
        const el = refs.current[i];
        if (!el) return;
        v.set(...a.dir).applyQuaternion(q);
        el.style.transform = `translate(${v.x * 34}px, ${-v.y * 34}px) scale(${0.86 + v.z * 0.16})`;
        el.style.opacity = String(0.62 + v.z * 0.38);
        el.style.zIndex = String(Math.round(v.z * 10) + 10);
      });
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="viewer" role="group" aria-label="Camera views">
      <div className="globe">
        {AXES.map((a, i) => (
          <button key={a.name} ref={(el) => { refs.current[i] = el; }} onClick={() => view(a.name)} title={`View from: ${a.label.toLowerCase()}`}>{a.label}</button>
        ))}
      </div>
      <button className="inside" onClick={() => view('inside')} title="Open the brain at the midline">Inside</button>
    </div>
  );
}
