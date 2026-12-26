import { useEffect, useRef, useState } from 'react';
import { FUNCTIONS } from '../content/functions';
import { brainModel, brainPick, useBrain } from '../state/brainState';
import { useCore } from '../state/store';
import { blur, centreSurround, edges, fieldToV1, luminance, motion, type Lesion } from '../sim/vision';
import { closeLab } from './Labs';

const W = 240, H = 160;
type Tab = 'follow' | 'map' | 'damage';
type Stage = 'eye' | 'lgn' | 'v1' | 'v2' | 'v4' | 'mt' | 'what' | 'streams';

const STAGES: { id: Stage; name: string; lights: string[]; text: string; tag: string }[] = [
  { id: 'eye', name: 'Eye', lights: [], tag: 'Live from the picture', text: 'Only the centre of your gaze is sharp. Your eyes jump several times a second to fill in the rest.' },
  { id: 'lgn', name: 'Thalamus', lights: ['thalamus'], tag: 'Live from the picture', text: 'Cells compare a spot with its surroundings. Even areas go quiet; changes in brightness get through.' },
  { id: 'v1', name: 'V1', lights: ['v1'], tag: 'Live from the picture', text: 'Each cell likes an edge at one angle. The colours show which angle is found where.' },
  { id: 'v2', name: 'V2', lights: ['v2', 'v3'], tag: 'Illustration', text: 'Short edges are joined into longer contours and borders between things.' },
  { id: 'v4', name: 'V4', lights: ['v4'], tag: 'Illustration', text: 'Colours are kept steady and grouped into simple shapes.' },
  { id: 'mt', name: 'MT / V5', lights: ['mt'], tag: 'Live from the picture', text: 'Only what moves counts. The arrows show direction and speed.' },
  { id: 'what', name: 'Objects', lights: ['lo', 'ffa'], tag: 'Illustration', text: 'Shapes become things you know: a ball, a house, a face.' },
  { id: 'streams', name: 'Two streams', lights: ['v3', 'mt', 'ppc'], tag: 'Illustration', text: '' },
];

const DAMAGE: { id: Lesion; name: string; text: string }[] = [
  { id: 'none', name: 'Healthy', text: 'The whole picture: sharp, coloured and moving.' },
  { id: 'v1', name: 'Left V1', text: 'The right half of the view is gone, in both eyes. The eyes themselves work. Many people describe it as nothing at all rather than black.' },
  { id: 'v4', name: 'V4, both sides', text: 'Colour drains away. Shapes and movement remain, in shades of grey.' },
  { id: 'mt', name: 'MT, both sides', text: 'Movement breaks into still pictures. This is extremely rare.' },
];

/** the little film the lab works on: a ball crossing a garden, with a house and a face */
function film(g: CanvasRenderingContext2D, t: number) {
  const sky = g.createLinearGradient(0, 0, 0, 110);
  sky.addColorStop(0, '#5aa9ea'); sky.addColorStop(1, '#cfe8f7');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#5fae57'; g.beginPath(); g.moveTo(0, 112); g.quadraticCurveTo(120, 92, W, 110); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  g.fillStyle = '#f4e3c2'; g.fillRect(24, 66, 52, 48); // house
  g.fillStyle = '#b5442f'; g.beginPath(); g.moveTo(16, 68); g.lineTo(50, 38); g.lineTo(84, 68); g.fill();
  g.fillStyle = '#5a3a28'; g.fillRect(43, 88, 14, 26);
  g.fillStyle = '#3d6ea8'; g.fillRect(29, 76, 10, 10); g.fillRect(61, 76, 10, 10);
  g.fillStyle = '#3f6fd1'; g.beginPath(); g.moveTo(166, 160); g.quadraticCurveTo(190, 104, 214, 160); g.fill(); // person
  g.fillStyle = '#c98d63'; g.beginPath(); g.ellipse(190, 92, 19, 23, 0, 0, 7); g.fill();
  g.fillStyle = '#3a2418'; g.beginPath(); g.ellipse(190, 78, 20, 13, 0, Math.PI, 0); g.fill();
  g.beginPath(); g.arc(183, 91, 2.2, 0, 7); g.arc(197, 91, 2.2, 0, 7); g.fill();
  g.strokeStyle = '#7d3b2c'; g.lineWidth = 2; g.beginPath(); g.arc(190, 98, 7, 0.3, Math.PI - 0.3); g.stroke();
  const [bx, by] = ballAt(t);
  g.save(); g.translate(bx, by); g.rotate(bx / 13);
  g.fillStyle = '#ef3f3f'; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill();
  g.fillStyle = '#ffe26b'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 13, 0, 1.05); g.fill(); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 13, Math.PI, Math.PI + 1.05); g.fill();
  g.restore();
}
/** back and forth with a bounce */
function ballAt(t: number): [number, number] {
  const p = (t / 5) % 2, u = p < 1 ? p : 2 - p;
  return [24 + u * 192, 128 - Math.abs(Math.sin(t * 2.4)) * 62];
}

function useFilm(canvas: React.RefObject<HTMLCanvasElement | null>, stage: Stage | null, lesion: Lesion) {
  useEffect(() => {
    const out = canvas.current!.getContext('2d', { willReadFrequently: true })!;
    const src = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!;
    const slow = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sw = W / 2, sh = H / 2;
    const small = Object.assign(document.createElement('canvas'), { width: sw, height: sh }).getContext('2d', { willReadFrequently: true })!;
    const lum = new Float32Array(W * H);
    let past: Float32Array | null = null, still = -1, raf = 0, last = 0, t = 0.9;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 48) return;
      t += (slow ? 0.25 : 1) * Math.min(0.1, last ? (now - last) / 1000 : 0.05);
      last = now;
      film(src, t);
      const img = src.getImageData(0, 0, W, H), d = img.data;
      if (stage === null) {
        // what is left of the picture after damage
        if (lesion === 'mt') { const k = Math.floor(t / 0.9); if (k === still) return; still = k; }
        if (lesion === 'v4') { luminance(d, lum); for (let i = 0; i < lum.length; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = lum[i] * 255; }
        out.putImageData(img, 0, 0);
        if (lesion === 'v1') { const f = out.createLinearGradient(W / 2 - 6, 0, W / 2 + 6, 0); f.addColorStop(0, 'rgba(70,74,84,0)'); f.addColorStop(1, 'rgba(70,74,84,1)'); out.fillStyle = f; out.fillRect(0, 0, W, H); }
        cross(out); return;
      }
      if (stage === 'eye') {
        out.putImageData(img, 0, 0);
        for (const [r0, b] of [[34, 2], [66, 4]] as const) {
          out.save(); out.beginPath(); out.rect(0, 0, W, H); out.arc(W / 2, H / 2, r0, 0, 7, true); out.clip();
          out.filter = `blur(${b}px)`; out.drawImage(src.canvas, 0, 0); out.restore();
        }
        cross(out); return;
      }
      luminance(d, lum);
      if (stage === 'lgn') {
        const c = centreSurround(lum, W, H);
        for (let i = 0; i < c.length; i++) { const v = 128 + c[i] * 620; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; }
        out.putImageData(img, 0, 0); return;
      }
      if (stage === 'v1' || stage === 'v2') {
        const e = edges(stage === 'v2' ? blur(lum, W, H, 1) : lum, W, H);
        for (let i = 0; i < lum.length; i++) {
          let s = Math.min(1, e.strength[i] * (stage === 'v1' ? 3.2 : 5));
          if (stage === 'v2') s = s > 0.42 ? 1 : 0;
          const [r, g, b] = stage === 'v1' ? wheel(e.angle[i] / Math.PI) : [150, 215, 255];
          d[i * 4] = 14 + r * s; d[i * 4 + 1] = 16 + g * s; d[i * 4 + 2] = 22 + b * s;
        }
        out.putImageData(img, 0, 0); return;
      }
      if (stage === 'v4') {
        for (let i = 0; i < d.length; i += 4) {
          const m = (d[i] + d[i + 1] + d[i + 2]) / 3;
          for (let k = 0; k < 3; k++) d[i + k] = Math.round((m + (d[i + k] - m) * 1.5) / 52) * 52;
        }
        out.putImageData(img, 0, 0); return;
      }
      if (stage === 'mt') {
        small.drawImage(src.canvas, 0, 0, sw, sh);
        const cur = luminance(small.getImageData(0, 0, sw, sh).data, new Float32Array(sw * sh));
        const flow = past ? motion(past, cur, sw, sh, 8, 4) : [];
        past = cur;
        out.globalAlpha = 1; out.fillStyle = '#0e1016'; out.fillRect(0, 0, W, H);
        out.globalAlpha = 0.2; out.drawImage(src.canvas, 0, 0); out.globalAlpha = 1;
        out.strokeStyle = out.fillStyle = '#ff6fae'; out.lineWidth = 2.4; out.lineCap = 'round';
        for (const f of flow) arrow(out, f.x * 2, f.y * 2, f.dx * 6, f.dy * 6);
        return;
      }
      out.drawImage(src.canvas, 0, 0);
      if (stage === 'what') {
        const [bx, by] = ballAt(t);
        for (const [x, y, w, h, n] of [[14, 36, 72, 80, 'house'], [166, 62, 48, 56, 'face'], [bx - 16, by - 16, 32, 32, 'ball']] as const) box(out, x, y, w, h, n);
      } else cross(out);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [canvas, stage, lesion]);
}
const cross = (g: CanvasRenderingContext2D) => { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(W / 2 - 5, H / 2); g.lineTo(W / 2 + 5, H / 2); g.moveTo(W / 2, H / 2 - 5); g.lineTo(W / 2, H / 2 + 5); g.stroke(); };
/** colour wheel for line angles: red = lying, green = upright, yellow and blue in between */
const WHEEL = [[255, 86, 86], [255, 206, 70], [82, 220, 130], [92, 150, 255]];
function wheel(u: number) { const p = (u * 4) % 4, i = Math.floor(p), f = p - i, a = WHEEL[i], b = WHEEL[(i + 1) % 4]; return a.map((v, k) => v + (b[k] - v) * f); }
function arrow(g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) {
  const a = Math.atan2(dy, dx), X = x + dx, Y = y + dy;
  g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke();
  g.beginPath(); g.moveTo(X + Math.cos(a) * 4, Y + Math.sin(a) * 4); g.lineTo(X + Math.cos(a + 2.4) * 6, Y + Math.sin(a + 2.4) * 6); g.lineTo(X + Math.cos(a - 2.4) * 6, Y + Math.sin(a - 2.4) * 6); g.fill();
}
function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, name: string) {
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
  g.font = '600 11px system-ui, sans-serif'; const tw = g.measureText(name).width + 8;
  g.fillStyle = '#fff'; g.fillRect(x, y - 14, tw, 14); g.fillStyle = '#14171f'; g.fillText(name, x + 4, y - 3.5);
}

function Follow() {
  const [i, setI] = useState(2);
  const [stream, setStream] = useState<'where' | 'what'>('where');
  const canvas = useRef<HTMLCanvasElement>(null);
  const s = STAGES[i];
  useFilm(canvas, s.id, 'none');
  useEffect(() => {
    useBrain.getState().set({ spots: [], paint: [], showLeft: true, showRight: true, highlight: s.id === 'streams' && stream === 'what' ? ['v4', 'lo', 'ffa'] : s.lights });
  }, [s, stream]);
  return (
    <>
      <canvas ref={canvas} width={W} height={H} className="film" role="img" aria-label={`The picture as ${s.name} handles it`} />
      <div className="stages">
        {STAGES.map((x, k) => <button key={x.id} className={k === i ? 'on' : ''} aria-current={k === i} onClick={() => setI(k)}>{x.name}</button>)}
      </div>
      {s.id === 'streams' ? (
        <>
          <div className="seg wide">
            <button className={stream === 'where' ? 'on' : ''} onClick={() => setStream('where')}>Where is it?</button>
            <button className={stream === 'what' ? 'on' : ''} onClick={() => setStream('what')}>What is it?</button>
          </div>
          <p>{stream === 'where' ? 'Upwards through V3 and MT to the parietal lobe: where things are, how they move, and how to reach them.' : 'Downwards through V4 to the object and face areas: what you are looking at.'} The two streams constantly share information.</p>
          <button className="player-link" onClick={() => useCore.getState().goTo('systems', 'vision')}>See the whole pathway →</button>
        </>
      ) : (
        <>
          <p>{s.text}</p>
          {s.id === 'v1' && <><Angles /><Columns /></>}
          <small className="tagline">{s.tag}{s.tag === 'Illustration' ? ': not a simulation of real cells' : ', using simplified versions of what the cells do'}</small>
        </>
      )}
      <div className="player-foot steps">
        <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
        <button className="btn primary" disabled={i === STAGES.length - 1} onClick={() => setI(i + 1)}>{i < STAGES.length - 1 ? `Next: ${STAGES[i + 1].name}` : 'End'}</button>
      </div>
    </>
  );
}

const Angles = () => (
  <div className="angles" aria-hidden>
    {[0, 45, 90, 135].map((a) => { const [r, g, b] = wheel(a / 180); return <svg key={a} viewBox="0 0 24 24"><line x1="4" x2="20" y1="12" y2="12" stroke={`rgb(${r},${g},${b})`} strokeWidth="4" strokeLinecap="round" transform={`rotate(${-a} 12 12)`} /></svg>; })}
  </div>
);

/** V1 seen from above: stripes for the two eyes, with patches for each edge angle laid over them */
function Columns() {
  const n = 26, m = 9;
  // smooth angle map: a few turning points, as in recordings of real V1
  const pins = [[4, 2, 1], [9.5, 6.5, -1], [14.5, 2.4, 1], [20, 6.2, -1], [24, 2, 1]];
  return (
    <details className="columns">
      <summary>Zoom into V1</summary>
      <svg viewBox={`0 0 ${n} ${m}`} role="img" aria-label="Illustration of the stripes for each eye and the patches for each edge angle in V1">
        {Array.from({ length: n * m }, (_, i) => { const x = i % n, y = Math.floor(i / n); let a = 0; for (const [px, py, s] of pins) a += (s * Math.atan2(y + 0.5 - py, x + 0.5 - px)) / 2; const [r, g, b] = wheel((((a / Math.PI) % 1) + 1) % 1); return <rect key={i} x={x} y={y} width="1.03" height="1.03" fill={`rgb(${r | 0},${g | 0},${b | 0})`} />; })}
        {[0, 1, 2, 3, 4].map((k) => <path key={k} d={`M${k * 6 - 1} 0q1.4 ${m / 4} 0 ${m / 2}t0 ${m / 2}h3q1.4 -${m / 4} 0 -${m / 2}t0 -${m / 2}z`} fill="#000" opacity="0.42" />)}
      </svg>
      <p>Colours: cells that like the same edge angle sit together. Dark and light bands: cells driven more by one eye or the other. A full set of both fits in about a millimetre or two.</p>
      <small className="tagline">Illustration, far too fine to show on the 3D brain</small>
    </details>
  );
}

function Where() {
  const [dot, setDot] = useState({ x: 0.45, y: 0.4 });
  const box = useRef<SVGSVGElement>(null);
  const v = fieldToV1(dot.x, dot.y);
  useEffect(() => { useBrain.getState().set({ highlight: [], paint: ['v1'], spotColor: '#ffffff' }); }, []);
  useEffect(() => { useBrain.getState().view(v.hemi === 'lh' ? 'v1lh' : 'v1rh'); }, [v.hemi]);
  useEffect(() => {
    const at = brainModel.current?.pointOn('v1', v.hemi, { x: v.at[0], y: v.at[1], z: v.at[2] } as never);
    if (at) useBrain.getState().set({ spots: [{ at: [at.x, at.y, at.z], r: 1.05 - 0.4 * v.along }] });
  }, [dot.x, dot.y]);
  const move = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2.1 - 1.05, y = 1.05 - ((e.clientY - r.top) / r.height) * 2.1;
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    setDot({ x, y });
  };
  const nudge = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const x = dot.x + d[0], y = dot.y + d[1]; if (Math.hypot(x, y) <= 1) setDot({ x, y });
  };
  const share = Math.round(fieldToV1(0.15, 0).along * 100);
  return (
    <>
      <svg ref={box} className="field" viewBox="-1.05 -1.05 2.1 2.1" role="application" aria-label="Your field of view. Use the arrow keys to move the dot." tabIndex={0} onKeyDown={nudge}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={(e) => e.buttons && move(e)}>
        <circle r="1" className="bg" />{[0.15, 0.4, 0.7].map((r) => <circle key={r} r={r} className="ring" />)}
        <path d="M-1 0H1M0-1V1" className="ring" /><text x="-0.82" y="-0.07">left</text><text x="0.82" y="-0.07">right</text>
        <circle cx={dot.x} cy={-dot.y} r="0.085" className="dot" />
      </svg>
      <p><b>{dot.x >= 0 ? 'Right' : 'Left'} side of the view → {v.hemi === 'lh' ? 'left' : 'right'} V1.</b>{' '}
        {Math.abs(dot.y) < 0.08 ? 'At eye level, it lands deep in the groove.' : dot.y > 0 ? 'It is above your gaze, so it lands below the groove.' : 'It is below your gaze, so it lands above the groove.'}</p>
      <p>{Math.hypot(dot.x, dot.y) < 0.18 ? 'Near the centre of gaze, a tiny move travels a long way across V1.' : 'Drag the dot to the middle: the glow moves to the back of the head and grows.'}</p>
      <small className="tagline">In this model the inner ring gets about {share}% of the length of V1. A textbook layout; yours differs in detail.</small>
    </>
  );
}

function Damage() {
  const [l, setL] = useState<Lesion>('none');
  const canvas = useRef<HTMLCanvasElement>(null);
  const d = DAMAGE.find((x) => x.id === l)!;
  useFilm(canvas, null, l);
  useEffect(() => {
    useBrain.getState().set({ spots: [], paint: [], highlight: l === 'none' ? [] : [l], showLeft: true, showRight: l !== 'v1' });
  }, [l]);
  return (
    <>
      <canvas ref={canvas} width={W} height={H} className="film" role="img" aria-label={`What someone might see: ${d.name}`} />
      <div className="stages">{DAMAGE.map((x) => <button key={x.id} className={x.id === l ? 'on' : ''} onClick={() => setL(x.id)}>{x.name}</button>)}</div>
      <p>{d.text}</p>
      <small className="tagline">An impression based on what patients describe. Keep your eyes on the cross.</small>
    </>
  );
}

export function VisionLab() {
  const [tab, setTab] = useState<Tab>('follow');
  // the picture is the thing to touch here, so clicks on the brain do nothing
  useEffect(() => { brainPick.handler = () => true; return () => { brainPick.handler = null; }; }, []);
  const v1 = FUNCTIONS.find((f) => f.id === 'v1')!;
  return (
    <section className="lab" aria-label="How you see" style={{ ['--c' as string]: v1.color }}>
      <div className="player-head"><b>How you see</b><button onClick={() => closeLab()} aria-label="Close">✕</button></div>
      <div className="seg wide" role="tablist">
        {([['follow', 'Step by step'], ['map', 'The map'], ['damage', 'If damaged']] as const).map(([id, n]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{n}</button>)}
      </div>
      {tab === 'follow' ? <Follow /> : tab === 'map' ? <Where /> : <Damage />}
    </section>
  );
}
