import * as THREE from 'three';
import { Level, type CameraHome } from '../Level';
import { BrainModel } from '../BrainModel';
import { useCore } from '../../state/store';
import { brainCamera, brainModel, brainPick, useBrain, type ViewPreset } from '../../state/brainState';
import { BrainCallouts } from '../BrainCallouts';
import { onTheme } from '../theme3d';
import { Studio } from '../studio';
import { structureById } from '../../content/regions';

export class BrainLevel extends Level {
  readonly id = 'brain' as const;
  readonly metersPerUnit = 0.01;
  readonly home: CameraHome = {
    position: new THREE.Vector3(30, 9, 34),
    target: new THREE.Vector3(0, 0.4, -1.6),
    minDistance: 12,
    maxDistance: 95,
  };

  private brain!: BrainModel;
  private unsub: (() => void)[] = [];
  private hovered: string | null = null;
  /** set when a click in the 3D view made the selection, so we do not fly the camera */
  private clickSelected = false;
  private autoHid: 'left' | null = null;
  private callouts!: BrainCallouts;
  private studio!: Studio;
  private shadow!: THREE.Mesh;
  /** the brain turns slowly until the user first touches it */
  private idleSpin = true;
  /** true after a double-click drilled from a lobe into its areas */
  private drilled = false;

  /** the loaded brain, for features that need points on its surface */
  get model() { return this.brain; }

  protected async load() {
    this.brain = await BrainModel.load((p) => this.ctx.progress(p));
    brainModel.current = this.brain;
    this.callouts = new BrainCallouts(this.brain, this.ctx);
    this.studio = new Studio(this.ctx.scene, this.ctx.camera, this.ctx.renderer);
    // a soft pool under the brain grounds it on the stage
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.set(0, -10.6, -2.6);
    this.shadow.renderOrder = -1;
    this.shadow.raycast = () => {};
    this.root.add(this.shadow);
  }

  enter() {
    this.root.add(this.brain.group);
    this.sync();
    this.callouts.enter();
    this.studio.enter();
    brainCamera.active = true;
    const stopSpin = () => { this.idleSpin = false; };
    const el = this.ctx.renderer.domElement;
    el.addEventListener('pointerdown', stopSpin);
    el.addEventListener('wheel', stopSpin, { passive: true });
    this.unsub.push(
      () => { el.removeEventListener('pointerdown', stopSpin); el.removeEventListener('wheel', stopSpin); },
      onTheme((light) => {
        const m = this.shadow.material as THREE.MeshBasicMaterial;
        m.color.set(light ? '#5b6680' : '#7f95d8');
        m.opacity = light ? 0.3 : 0.1;
      }),
      useBrain.subscribe((n, p) => {
        if (n.viewPreset && n.viewPreset !== p.viewPreset) this.applyPreset(n.viewPreset.name);
        if (n.explode > 0.3 !== p.explode > 0.3) this.frameLineup(n.explode > 0.3);
        if (n.highlight !== p.highlight && n.highlight.length) this.lookAt(n.highlight);
        this.sync();
      }),
      useCore.subscribe((s, p) => {
        if (s.selection.brain !== p.selection.brain) {
          this.onSelection(s.selection.brain);
          this.sync();
        }
      }),
    );
  }

  arrived() {
    // arriving with something already chosen (search, tour): bring it into view
    const id = useCore.getState().selection.brain;
    if (id) this.onSelection(id);
  }

  exit() {
    this.unsub.forEach((u) => u());
    this.unsub = [];
    this.hovered = null;
    this.brain.setView({ hovered: null });
    this.callouts.exit();
    this.studio.exit();
    brainCamera.active = false;
    this.ctx.controls.autoRotate = false;
  }

  /** step back to take in the whole line-up, and return when it is put together again */
  private frameLineup(open: boolean) {
    this.idleSpin = false;
    const t = this.home.target.clone();
    const p = open ? t.clone().add(new THREE.Vector3(-0.1, 0.16, 0.98).normalize().multiplyScalar(74)) : this.home.position;
    void this.ctx.flyTo(p, t, 1.1);
  }

  /** turn the brain so the lit structures face the viewer */
  private lookAt(ids: string[]) {
    this.idleSpin = false;
    const dir = new THREE.Vector3();
    for (const id of ids) {
      const a = this.brain.anchorOf(id, 'lh');
      if (a) dir.add(a.position.clone().sub(this.brain.center).normalize());
    }
    if (dir.lengthSq() < 1e-4) dir.set(1, 0.2, 0.6);
    dir.normalize();
    dir.x = Math.max(dir.x, 0.75);
    dir.y = THREE.MathUtils.clamp(dir.y, -0.1, 0.45);
    const t = this.home.target.clone();
    void this.ctx.flyTo(t.clone().addScaledVector(dir.normalize(), 46), t, 1.2);
  }

  /** one-click camera views from the view widget */
  private applyPreset(name: ViewPreset) {
    this.idleSpin = false;
    const b = useBrain.getState();
    const t = this.home.target.clone();
    const dirs: Record<ViewPreset, [number, number, number]> = {
      left: [1, 0.06, 0.02], right: [-1, 0.06, 0.02], front: [0.02, 0.05, 1], back: [0.02, 0.1, -1],
      top: [0.01, 1, 0.12], bottom: [0.01, -1, 0.12], inside: [1, 0.12, 0.06], home: [0, 0, 0],
      v1lh: [-1, 0.14, -0.6], v1rh: [1, 0.14, -0.6],
    };
    if (name === 'v1lh' || name === 'v1rh') {
      // V1 lies on the inner face: show one half of the brain and look at it from the middle
      b.set({ showLeft: name === 'v1lh', showRight: name === 'v1rh' });
      void this.ctx.flyTo(t.clone().addScaledVector(new THREE.Vector3(...dirs[name]).normalize(), 42), t, 0.9);
      return;
    }
    if (name === 'inside') {
      // look at the inner face of the right hemisphere: the left one steps aside
      if (b.showLeft) { b.set({ showLeft: false, showRight: true }); this.autoHid = 'left'; }
    } else if (this.autoHid) {
      b.set({ showLeft: true });
      this.autoHid = null;
    }
    if (name === 'home') { void this.ctx.flyTo(this.home.position, this.home.target, 0.9); return; }
    const dir = new THREE.Vector3(...dirs[name]).normalize();
    void this.ctx.flyTo(t.clone().addScaledVector(dir, 46), t, 0.9);
  }

  private sync() {
    const b = useBrain.getState();
    let selected = useCore.getState().selection.brain;
    // clicks pick areas when the area map is on or an area is selected, lobes otherwise
    const s = selected ? structureById.get(selected) : undefined;
    const granularity = b.quizzing ? b.quizzing : s?.kind === 'area' || ((b.look === 'areas' || b.look === 'functions') && s?.kind !== 'lobe') ? 'areas' : s?.kind === 'lobe' || !this.drilled ? 'lobes' : 'areas';
    if (!s) this.drilled = false;
    if (granularity !== b.granularity) {
      useBrain.getState().set({ granularity });
      return;
    }
    this.brain.setSpots(b.spots, b.spotColor);
    this.brain.setView({
      look: b.look, granularity, selected, hovered: this.hovered ?? b.uiHover, cortexOpacity: b.cortexOpacity, showLeft: b.showLeft,
      showRight: b.showRight, explode: b.explode, clipAxis: b.clipAxis, clipPos: b.clipPos, glass: false,
      hidden: b.hidden, isolated: b.isolated, highlight: b.highlight, paint: b.paint, lit: [],
    });
  }

  /** when something is chosen from a list / search, bring it into view */
  private onSelection(id: string | null) {
    const b = useBrain.getState();
    if (this.autoHid && (!id || this.clickSelected)) {
      if (!id) { b.set({ showLeft: true }); this.autoHid = null; }
    }
    if (!id || this.clickSelected) {
      // deselected from the panel (Back, Esc): return to the overview framing
      if (!id && !this.clickSelected) void this.ctx.flyTo(this.home.position, this.home.target, 0.9);
      this.clickSelected = false;
      return;
    }
    const s = structureById.get(id);
    if (!s) return;
    const c = this.brain.centroidOf(id, 'rh');
    const cortical = s.kind === 'area' || s.kind === 'fiber' || s.id === 'cingulate';
    const medial = s.medial ?? (cortical && !s.from && Math.abs(c.x) < 1.9);
    if (medial && b.showLeft && b.showRight && b.clipAxis === 'none') {
      // medial surfaces face the midline: hide the left hemisphere to look at the right one's inner face
      b.set({ showLeft: false });
      this.autoHid = 'left';
    } else if (!medial && this.autoHid) {
      b.set({ showLeft: true });
      this.autoHid = null;
    }
    const r = Math.max(this.brain.radiusOf(id), 2.5);
    const dist = THREE.MathUtils.clamp(r * 5, 32, 60);
    let dir: THREE.Vector3;
    if (s.from) dir = new THREE.Vector3(...s.from);
    else if (medial) dir = new THREE.Vector3(1, 0.18, 0.12);
    else if (cortical || s.kind === 'lobe') {
      const lc = this.brain.centroidOf(id, 'lh');
      dir = lc.clone().sub(this.brain.center);
      dir.x = Math.max(dir.x, 2.5);
      dir.y += 1.2;
    } else dir = this.ctx.camera.position.clone().sub(this.ctx.controls.target);
    dir.normalize();
    const target = s.kind === 'lobe' || cortical ? this.home.target.clone() : this.brain.centroidOf(id);
    const d = s.kind === 'lobe' || cortical ? 46 : dist;
    void this.ctx.flyTo(target.clone().add(dir.multiplyScalar(d)), target, 1.0);
  }

  update(dt: number) {
    const core = useCore.getState();
    this.ctx.controls.autoRotate = this.idleSpin && !core.selection.brain && core.tourStep === null
      && !useBrain.getState().highlight.length && !useBrain.getState().lab;
    this.ctx.controls.autoRotateSpeed = 0.55;
    this.brain.update(dt);
    this.callouts.update(dt);
    const q = this.ctx.camera.quaternion;
    brainCamera.quaternion.x = q.x; brainCamera.quaternion.y = q.y; brainCamera.quaternion.z = q.z; brainCamera.quaternion.w = q.w;
  }

  onHover(ray: THREE.Raycaster | null) {
    const hit = ray ? this.brain.pick(ray) : null;
    const id = hit?.id ?? null;
    if (id !== this.hovered) {
      this.hovered = id;
      this.brain.setView({ hovered: id });
      const s = id ? structureById.get(id) : null;
      useCore.getState().set({ hover: s && !useBrain.getState().quizzing ? { text: s.name, sub: s.tagline } : null });
    }
    return !!id;
  }

  onClick(ray: THREE.Raycaster) {
    const hit = this.brain.pick(ray);
    if (brainPick.handler?.(hit?.id ?? null, hit?.point)) return;
    const cur = useCore.getState().selection.brain;
    this.clickSelected = true;
    const next = hit?.id ?? null;
    if (next === cur) { this.clickSelected = false; return; }
    useCore.getState().select('brain', next);
    this.clickSelected = false;
  }

  onDoubleClick(ray: THREE.Raycaster) {
    const hit = this.brain.pick(ray);
    if (!hit) return;
    // double-click a lobe to drill into its areas; otherwise frame the structure
    const s = structureById.get(hit.id);
    if (s?.kind === 'lobe') {
      this.drilled = true;
      this.brain.setView({ granularity: 'areas' });
      const fine = this.brain.pick(ray);
      this.clickSelected = true;
      useCore.getState().select('brain', fine?.id ?? hit.id);
      this.clickSelected = false;
      return;
    }
    const dir = this.ctx.camera.position.clone().sub(this.ctx.controls.target).normalize();
    const r = Math.max(this.brain.radiusOf(hit.id), 2.2);
    void this.ctx.flyTo(hit.point.clone().add(dir.multiplyScalar(r * 4.5)), hit.point, 0.8);
  }

  diveTarget() {
    const sel = useCore.getState().selection.brain;
    return sel ? this.brain.centroidOf(sel) : null;
  }
}
