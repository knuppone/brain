import * as THREE from 'three';
import type { BrainModel } from './BrainModel';
import type { LevelContext } from './Level';
import { useBrain } from '../state/brainState';
import { useCore } from '../state/store';
import { FUNCTIONS } from '../content/functions';
import { areasOf, DEEP, structureById } from '../content/regions';

const OVERVIEW = ['frontal', 'parietal', 'temporal', 'occipital', 'cerebellum', 'medulla'];
const LEFT_NAMED = new Set(['pallidum', 'hippocampus', 'ventricles', 'accumbens']);
const SMALL = new Set(['hypothalamus', 'accumbens', 'pallidum', 'midbrain', 'pons']);
/** one-word names for narrow screens */
const TINY: Record<string, string> = {
  m1: 'Motor', premotor: 'Premotor', sma: 'SMA', s1: 'Touch', broca: 'Broca', wernicke: 'Wernicke', auditory: 'Hearing',
  pfc: 'Prefrontal', ofc: 'Orbitofrontal', ppc: 'Space', mt: 'MT', lo: 'Objects', ffa: 'Faces',
};
const SVG = 'http://www.w3.org/2000/svg';

interface Callout {
  id: string;
  el: HTMLButtonElement;
  line: SVGPolylineElement;
  dot: SVGCircleElement;
  side: -1 | 1;
  y: number;
  shown: number;
  w: number;
}

/** Atlas-style name labels: they sit beside the brain and point at it with leader lines. */
export class BrainCallouts {
  private layer = document.createElement('div');
  private svg = document.createElementNS(SVG, 'svg');
  private items = new Map<string, Callout>();
  private v = new THREE.Vector3();
  private n = new THREE.Vector3();
  private eye = new THREE.Vector3();

  constructor(private brain: BrainModel, private ctx: LevelContext) {
    this.layer.className = 'callouts';
    this.layer.append(this.svg);
  }

  enter() { this.ctx.renderer.domElement.parentElement!.append(this.layer); }
  exit() { this.layer.remove(); }

  /** which structures deserve a name right now */
  private wanted(phone: boolean): string[] {
    const b = useBrain.getState();
    if (!b.labels || b.quizzing) return [];
    if (b.highlight.length) return b.highlight;
    if (b.paint.length) return b.paint;
    const sel = useCore.getState().selection.brain;
    const s = sel ? structureById.get(sel) : undefined;
    if (s?.kind === 'lobe') return phone ? [s.id] : areasOf(s.id).map((a) => a.id);
    if (s) return [s.id];
    if (b.look === 'functions' && b.explode < 0.3 && b.cortexOpacity > 0.6) return FUNCTIONS.map((f) => f.id);
    if (b.explode > 0.3) return DEEP.filter((d) => d.kind !== 'fiber' && !(phone && SMALL.has(d.id))).map((d) => d.id);
    if (b.cortexOpacity < 0.6) return DEEP.filter((d) => d.kind === 'deep').map((d) => d.id);
    return phone ? OVERVIEW.slice(0, 4) : OVERVIEW;
  }

  private make(id: string): Callout {
    const s = structureById.get(id)!;
    const el = document.createElement('button');
    el.className = 'callout-tag';
    el.style.setProperty('--c', s.color);
    el.textContent = (this.layer.clientWidth <= 860 && TINY[id]) || (FUNCTIONS.find((f) => f.id === id)?.short ?? s.name.replace(/ \(.*\)$/, ''));
    el.onclick = () => useCore.getState().select('brain', id);
    el.onpointerenter = () => useBrain.getState().set({ uiHover: id });
    el.onpointerleave = () => useBrain.getState().set({ uiHover: null });
    const line = document.createElementNS(SVG, 'polyline');
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('r', '3');
    dot.style.fill = s.color;
    this.svg.append(line, dot);
    this.layer.append(el);
    const c: Callout = { id, el, line, dot, side: 1, y: NaN, shown: 0, w: el.offsetWidth };
    this.items.set(id, c);
    return c;
  }

  update(dt: number) {
    const W = this.layer.clientWidth, H = this.layer.clientHeight;
    if (!W || !H) return;
    const phone = W <= 860;
    const cam = this.ctx.camera;
    const open = useCore.getState().panelOpen;
    const b0 = useBrain.getState();
    // the free part of the stage, in pixels
    const left = phone ? 8 : b0.lab ? 372 : 252, right = phone ? W - 8 : W - (open ? 400 : 24);
    const top = phone ? 104 : 76, bottom = phone ? (open ? H * 0.64 - 70 : b0.lab ? H * 0.5 - 20 : H - 80) : H - 100;
    const project = (p: THREE.Vector3) => {
      this.v.copy(p).project(cam);
      return [(this.v.x * 0.5 + 0.5) * W, (-this.v.y * 0.5 + 0.5) * H] as const;
    };
    const [cx] = project(this.brain.center);
    // half-width of the brain on screen, so labels stand clear of it
    const [ex] = project(this.v.set(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar(8.4).add(this.brain.center).clone());
    const half = Math.abs(ex - cx);
    const want = new Set(this.wanted(phone).filter((id) => this.brain.isShown(id)));
    const b = useBrain.getState();
    const seeThrough = b.highlight.length > 0 || b.cortexOpacity < 0.6 || b.explode > 0.3;
    const place: { c: Callout; x: number; y: number }[] = [];
    if (b.explode > 0.3) { this.captions(want, phone, project, dt); return; }
    for (const id of want) {
      let best: { x: number; y: number; f: number } | null = null;
      for (const hemi of ['lh', 'rh'] as const) {
        if (hemi === 'lh' ? !b.showLeft : !b.showRight) continue;
        const a = this.brain.anchorOf(id, hemi);
        if (!a) continue;
        const pos = a.position.clone().add(this.brain.offsetOf(id, hemi));
        this.eye.copy(cam.position).sub(pos).normalize();
        const kind = structureById.get(id)!.kind;
        const surface = kind === 'lobe' || kind === 'area' || kind === 'cerebellum';
        // facing: the lobe's overall direction counts more than the tilt of one fold
        const f = surface
          ? this.n.copy(a.position).sub(this.brain.center).normalize().multiplyScalar(0.75).addScaledVector(a.normal, 0.25).dot(this.eye)
          : 0.3 + 0.01 * this.eye.x;
        if (surface && !seeThrough && f < 0.04) continue;
        if (!best || f > best.f) { const [x, y] = project(pos); best = { x, y, f }; }
      }
      if (!best || best.x < 0 || best.x > W || best.y < 0 || best.y > H) continue;
      const c = this.items.get(id) ?? this.make(id);
      // a small dead zone stops labels flipping sides while the brain turns
      if (Math.abs(best.x - cx) > 26 || c.shown < 0.05) c.side = best.x < cx ? -1 : 1;
      place.push({ c, x: best.x, y: best.y });
    }
    const gap = phone ? 26 : 32;
    const k = 1 - Math.exp(-dt * 12);
    for (const side of [-1, 1] as const) {
      const col = place.filter((p) => p.c.side === side).sort((a, q) => a.y - q.y);
      if (!col.length) continue;
      // spread the column so that no two labels touch, staying close to their targets
      const ys = col.map((p) => THREE.MathUtils.clamp(p.y, top, bottom));
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
      const over = ys[ys.length - 1] - bottom;
      if (over > 0) for (let i = ys.length - 1, lim = bottom; i >= 0; i--, lim -= gap) ys[i] = Math.min(ys[i], lim);
      const edge = side < 0 ? Math.max(left, cx - half - Math.max(...col.map((p) => p.c.w)) - (phone ? 0 : 34)) : Math.min(right, cx + half + Math.max(...col.map((p) => p.c.w)) + (phone ? 0 : 34));
      col.forEach((p, i) => {
        const c = p.c;
        c.y = Number.isNaN(c.y) || c.shown < 0.05 ? ys[i] : c.y + (ys[i] - c.y) * k;
        const x0 = side < 0 ? edge : edge - c.w;
        const lx = side < 0 ? edge + c.w + 4 : edge - c.w - 4;
        const knee = lx + (side < 0 ? 14 : -14);
        c.el.style.transform = `translate(${x0.toFixed(1)}px, ${(c.y - 12).toFixed(1)}px)`;
        c.line.setAttribute('points', `${lx.toFixed(1)},${c.y.toFixed(1)} ${knee.toFixed(1)},${c.y.toFixed(1)} ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        c.dot.setAttribute('cx', p.x.toFixed(1));
        c.dot.setAttribute('cy', p.y.toFixed(1));
      });
    }
    this.fade(new Set(place.map((p) => p.c.id)), k, true);
  }

  /** in the pulled-apart line-up each piece carries its name underneath */
  private captions(want: Set<string>, phone: boolean, project: (p: THREE.Vector3) => readonly [number, number], dt: number) {
    const boxes: [number, number, number, number][] = [];
    const on = new Set<string>();
    for (const id of want) {
      const c = this.items.get(id) ?? this.make(id);
      // pairs are named once, alternating sides so the captions have room; the stem is named beside itself
      const [px, py] = project(this.brain.captionOf(id, LEFT_NAMED.has(id) ? 'lh' : 'rh'));
      const stem = structureById.get(id)!.kind === 'stem';
      const x = stem ? px + c.w / 2 + (phone ? 14 : 34) : id === 'cerebellum' ? px - (phone ? 40 : 90) : px;
      let y = stem ? py - 34 : py + 4;
      for (let tries = 0; tries < 6; tries++) {
        const hit = boxes.find((q) => x - c.w / 2 < q[2] && x + c.w / 2 > q[0] && y < q[3] && y + 20 > q[1]);
        if (!hit) break;
        y = hit[3] + 2;
      }
      boxes.push([x - c.w / 2, y, x + c.w / 2, y + 20]);
      c.y = NaN;
      c.el.style.transform = `translate(${(x - c.w / 2).toFixed(1)}px, ${y.toFixed(1)}px)`;
      on.add(id);
    }
    this.fade(on, 1 - Math.exp(-dt * 12), false);
  }

  private fade(on: Set<string>, k: number, lines: boolean) {
    for (const c of this.items.values()) {
      c.shown += ((on.has(c.id) ? 1 : 0) - c.shown) * k;
      const o = c.shown < 0.02 ? '0' : c.shown.toFixed(2);
      c.el.style.opacity = o;
      c.line.style.opacity = c.dot.style.opacity = lines ? o : '0';
      c.el.style.pointerEvents = on.has(c.id) ? 'auto' : 'none';
    }
  }
}
