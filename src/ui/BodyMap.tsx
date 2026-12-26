import { useEffect, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { BODY, BODY_NOTE, type BodyPart } from '../content/bodymap';
import { brainModel, brainPick, useBrain } from '../state/brainState';
import { closeLab } from './Labs';
import { startScenario } from './ScenarioPanel';
import { isTouch } from './touch';

type Side = 'left' | 'right';
/** MNI mm → scene cm, on the half of the brain opposite the body side */
const place = ([x, y, z]: [number, number, number], side: Side) => new Vector3((side === 'right' ? -x : x) / 10, z / 10, y / 10);

/** the figure, morphing between real proportions (k = 0) and its share of the cortex (k = 1) */
function Figure({ k, part, side, onPick }: { k: number; part: string; side: Side; onPick: (id: string, s: Side) => void }) {
  const mix = (a: number, b: number) => a + (b - a) * k;
  const head = mix(21, 35), hy = mix(34, 46), lip = mix(7, 21), tw = mix(24, 13), top = hy + head + mix(5, 3), th = mix(76, 34);
  const arm = mix(76, 48), hand = mix(1, 3.1), leg = mix(92, 42), foot = mix(1, 1.25), aw = mix(12, 7), lw = mix(15, 8);
  const hip = top + th;
  const on = (id: string, s?: Side) => (part === id && (!s || s === side) ? 'bp on' : 'bp');
  const hit = (id: string, s: Side) => ({ onClick: () => onPick(id, s), role: 'button', tabIndex: 0, 'aria-label': `${BODY.find((b) => b.id === id)!.name}, ${s} side`,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(id, s); } } });
  // parts in the middle belong to both sides: keep whichever side is active
  const mid = (id: string) => hit(id, side);
  return (
    <svg className="figure" viewBox="0 0 240 262" aria-label="A body. Choose a part.">
      {([[-1, 'right'], [1, 'left']] as const).map(([d, s]) => {
        const sx = 120 + d * (tw + 3), sy = top + 8, ex = sx + d * arm * 0.62, ey = sy + arm * 0.8;
        const lx = 120 + d * tw * 0.52, fy = hip + leg;
        return (
          <g key={s}>
            <path className={on('leg', s)} {...hit('leg', s)} d={`M${lx} ${hip}L${lx + d * 5} ${fy}`} strokeWidth={lw} />
            <path className={on('foot', s)} {...hit('foot', s)} d={`M${lx + d * 5} ${fy + 4}l${d * 13 * foot} 2`} strokeWidth={11 * foot} />
            <path className={on('arm', s)} {...hit('arm', s)} d={`M${sx} ${sy}L${ex} ${ey}`} strokeWidth={aw} />
            <g className={on('hand', s)} {...hit('hand', s)} transform={`translate(${ex + d * 4 * hand} ${ey + 5 * hand}) rotate(${-d * 38}) scale(${hand})`}>
              <circle r="6.5" />{[-26, -9, 8, 25].map((a) => <path key={a} d="M0 4V15" strokeWidth="3.2" transform={`rotate(${a})`} />)}<path d="M0 3V11" strokeWidth="3.4" transform={`rotate(${d * 68})`} />
            </g>
          </g>
        );
      })}
      <rect className={on('trunk')} {...mid('trunk')} x={120 - tw} y={top} width={tw * 2} height={th + 5} rx={tw * 0.6} />
      <circle className={on('face')} {...mid('face')} cx="120" cy={hy} r={head} />
      <g className="eyes"><circle cx={120 - head * 0.36} cy={hy - head * 0.14} r={head * 0.09} /><circle cx={120 + head * 0.36} cy={hy - head * 0.14} r={head * 0.09} /></g>
      <path className={on('tongue')} {...mid('tongue')} d={`M120 ${hy + head * 0.45}v${lip * 0.62}`} strokeWidth={lip * 0.85} />
      <path className={on('lips')} {...mid('lips')} d={`M${120 - lip} ${hy + head * 0.42}q${lip} ${lip * 0.5} ${lip * 2} 0`} strokeWidth={lip * 0.42} fill="none" />
    </svg>
  );
}

export function BodyMap() {
  const [part, setPart] = useState('hand');
  const [side, setSide] = useState<Side>('right');
  const [brainSize, setBrainSize] = useState(false);
  const [k, setK] = useState(0);
  const p: BodyPart = BODY.find((b) => b.id === part)!;
  const raf = useRef(0);

  useEffect(() => { useBrain.getState().set({ highlight: [], paint: ['m1', 's1'], spotColor: '#ffffff' }); }, []);
  // the foot area hides on the inner face, so that one is shown from the middle
  const inner = part === 'foot';
  useEffect(() => {
    if (inner) { useBrain.getState().view(side === 'right' ? 'v1lh' : 'v1rh'); return; }
    useBrain.getState().set({ showLeft: true, showRight: true });
    useBrain.getState().view(side === 'right' ? 'left' : 'right');
  }, [side, inner]);
  useEffect(() => {
    const m = brainModel.current; if (!m) return;
    const hemi = side === 'right' ? 'lh' : 'rh';
    const spots = (['m1', 's1'] as const).map((a) => m.pointOn(a, hemi, place(p[a], side))).filter((v): v is Vector3 => !!v)
      .map((v) => ({ at: [v.x, v.y, v.z] as [number, number, number], r: 0.55 + p.share * 0.42 }));
    useBrain.getState().set({ spots });
  }, [p, side]);
  // the other way round: touch the strip, see the body part
  useEffect(() => {
    brainPick.handler = (id, at) => {
      if ((id !== 'm1' && id !== 's1') || !at) return true;
      const s: Side = at.x > 0 ? 'right' : 'left', v = new Vector3(at.x, at.y, at.z);
      const best = BODY.reduce((a, b) => (place(b[id], s).distanceTo(v) < place(a[id], s).distanceTo(v) ? b : a));
      setSide(s); setPart(best.id);
      return true;
    };
    return () => { brainPick.handler = null; };
  }, []);
  useEffect(() => {
    const from = k, to = brainSize ? 1 : 0, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setK(to); return; }
    const step = (t: number) => { const u = Math.min(1, (t - t0) / 650), e = u * u * (3 - 2 * u); setK(from + (to - from) * e); if (u < 1) raf.current = requestAnimationFrame(step); };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [brainSize]);

  return (
    <section className="lab body" aria-label="Your body on the brain" style={{ ['--c' as string]: '#f0605a' }}>
      <div className="player-head"><b>Your body on the brain</b><button onClick={() => closeLab()} aria-label="Close">✕</button></div>
      <div className="body-row">
        <Figure k={k} part={part} side={side} onPick={(id, s) => { setPart(id); setSide(s); }} />
        <div className="body-text">
          <h3>{p.name}</h3>
          <p><b>{side === 'right' ? 'Right' : 'Left'} side of the body, {side === 'right' ? 'left' : 'right'} side of the brain.</b> {p.note}</p>
          <p className="key"><i style={{ background: '#f0605a' }} /> Motor cortex moves it<br /><i style={{ background: '#f2c14e' }} /> Touch cortex feels it</p>
        </div>
      </div>
      <div className="seg wide">
        <button className={brainSize ? '' : 'on'} onClick={() => setBrainSize(false)}>Real size</button>
        <button className={brainSize ? 'on' : ''} onClick={() => setBrainSize(true)}>Size in the brain</button>
      </div>
      <div className="player-foot">
        <button className="btn primary" onClick={() => startScenario('wiggle')}>Watch a hand move</button>
        <small>{isTouch ? 'Or tap the coloured strips' : 'Or click the coloured strips'}</small>
      </div>
      <small className="tagline">{BODY_NOTE}</small>
    </section>
  );
}
