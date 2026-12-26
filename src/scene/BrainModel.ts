import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AREAS, DEEP, LOBES, structureById, type Structure } from '../content/regions';
import { FUNCTIONS, isFunction } from '../content/functions';
import { onTheme, setGlowBlend } from './theme3d';
import { addFolia, CortexPaint, createCortexDepthMaterial, createCortexMaterial, REGION_SLOTS } from './CortexMaterial';

/** MNI millimetres (x right, y front, z up) → scene centimetres (+x subject-left, +y up, +z front) */
export const mni = (x: number, y: number, z: number) => new THREE.Vector3(-x / 10, z / 10, y / 10);

export const modelUrl = (file: string) => `${import.meta.env.BASE_URL}models/${file}`;

const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);

export function loadGLB(file: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    new GLTFLoader().setDRACOLoader(draco).load(modelUrl(file), (g) => resolve(g.scene), undefined, reject);
  });
}

export type Granularity = 'lobes' | 'areas' | 'functions';
/** how the cortex is painted at rest: natural tissue, or the colour map by lobe / by area */
export type Look = 'natural' | 'lobes' | 'functions' | 'areas';
export type ClipAxis = 'none' | 'sagittal' | 'coronal' | 'axial';

export interface BrainView {
  look: Look;
  granularity: Granularity;
  /** structure ids removed from view */
  hidden: string[];
  /** when set, only this structure is shown */
  isolated: string | null;
  /** structure ids lit up together (scenarios, find-it feedback), in addition to the selection */
  highlight: string[];
  /** structures coloured in place without fading the rest */
  paint: string[];
  selected: string | null;
  hovered: string | null;
  /** 0 = invisible cortex, 1 = solid */
  cortexOpacity: number;
  showLeft: boolean;
  showRight: boolean;
  explode: number;
  clipAxis: ClipAxis;
  /** -1..1 along the chosen axis */
  clipPos: number;
  /** see-through outline rendering of the whole brain (Systems level) */
  glass: boolean;
  /** ids that stay lit in glass mode */
  lit: string[];
}

const DEFAULT_VIEW: BrainView = {
  look: 'natural', granularity: 'lobes', hidden: [], isolated: null, highlight: [], paint: [], selected: null, hovered: null, cortexOpacity: 1, showLeft: true, showRight: true,
  explode: 0, clipAxis: 'none', clipPos: 0, glass: false, lit: [],
};

interface Part {
  mesh: THREE.Mesh;
  cap?: THREE.Mesh;
  prepass?: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  stem: string;
  /** an area folded out of sight (insula, Heschl's gyrus): drawn only when asked for */
  buried?: boolean;
  /** cortex hemispheres only: geometry bookkeeping for picking, explode and anchors */
  ctx?: CortexHemi;
  hemi: 'lh' | 'rh' | 'mid';
  cortex: boolean;
  area?: Structure; // finest structure owning this mesh
  lobe?: Structure;
  centroid: THREE.Vector3;
  explodeDir: THREE.Vector3;
  targetColor: THREE.Color;
  targetOpacity: number;
  targetEmissive: number;
  targetOffset: THREE.Vector3;
}

const GREY = new THREE.Color('#8b8f9a');
const DARK = new THREE.Color('#596072');
const DIM = new THREE.Color('#6d7282');
/** areas on the underside of the brain, behind the cerebellum */
const COVERED = new Set(['v4', 'ffa', 'lingual', 'fusiform']);
const tmpC = new THREE.Color();
const TISSUE_CB = new THREE.Color('#a86a55');
const TISSUE_BS = new THREE.Color('#d9ab8c');
const TISSUE_DEEP = new THREE.Color('#b9756b');

/** the Desikan–Killiany names in atlas order: index = region id baked into the cortex mesh */
const APARC = [
  'unknown', 'bankssts', 'caudalanteriorcingulate', 'caudalmiddlefrontal', 'corpuscallosum', 'cuneus', 'entorhinal',
  'fusiform', 'inferiorparietal', 'inferiortemporal', 'isthmuscingulate', 'lateraloccipital', 'lateralorbitofrontal',
  'lingual', 'medialorbitofrontal', 'middletemporal', 'parahippocampal', 'paracentral', 'parsopercularis',
  'parsorbitalis', 'parstriangularis', 'pericalcarine', 'postcentral', 'posteriorcingulate', 'precentral', 'precuneus',
  'rostralanteriorcingulate', 'rostralmiddlefrontal', 'superiorfrontal', 'superiorparietal', 'superiortemporal',
  'supramarginal', 'frontalpole', 'temporalpole', 'transversetemporal', 'insula',
];

/** functional areas use the region slots after the anatomical ones */
const FN0 = APARC.length;
const REGIONS = FN0 + FUNCTIONS.length;

interface CortexHemi {
  /** region id per triangle corner (3 per triangle, non-indexed order), for the label set in use */
  cornerRegion: Uint8Array;
  /** both label sets: by anatomy, and by function (falling back to anatomy where no function is mapped) */
  sets: { anatomy: Uint8Array; functions: Uint8Array };
  /** per region: centroid, bounding box and a surface anchor (point + outward normal) */
  regions: { box: THREE.Box3; anchor: THREE.Vector3; normal: THREE.Vector3; count: number }[];
}

export interface Anchor { position: THREE.Vector3; normal: THREE.Vector3 }

/** resting opacity of deep structures: just enough translucency to feel like tissue, not plastic */
const DEEP_OPACITY = 0.92;
/** shared by every brain material: strength and colour of the soft rim light */
export const brainRim = { strength: { value: 0.3 }, color: { value: new THREE.Color('#dfe9ff') } };

function addRim(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = brainRim.strength;
    shader.uniforms.uRimColor = brainRim.color;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRim;\nuniform vec3 uRimColor;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uRimColor * uRim * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);`,
      );
  };
}

function glassMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color('#8fb4ff') }, uStrength: { value: 1 }, uLight: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength; uniform float uLight; varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        // dark stage: add light. light stage: translucent ink of the same shape.
        if (uLight > 0.5) gl_FragColor = vec4(uColor, (0.035 + f * 0.5) * uStrength);
        else gl_FragColor = vec4(uColor * (0.05 + f * 0.75) * uStrength, 1.0);
      }`,
  });
}

export class BrainModel {
  readonly group = new THREE.Group();
  readonly center = new THREE.Vector3(0, 0.6, -1.6);
  readonly clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 100);
  view: BrainView = { ...DEFAULT_VIEW };

  private parts: Part[] = [];
  private byStem = new Map<string, Part[]>();
  private regionProxy = new Map<string, THREE.BufferGeometry>();
  /** solid copies of single regions, shown inside a ghosted brain so that far-side areas still read */
  private solids: { mesh: THREE.Mesh; region: number; hemi: 'lh' | 'rh' }[] = [];
  private glass = glassMaterial();
  /** outline colour of the glass brain per theme (Systems level may tune these) */
  glassDark = '#8fb4ff';
  glassLight = '#3d5aa8';
  private centroidCache = new Map<string, THREE.Vector3>();
  private dirty = true;
  private light = false;
  private paint = new CortexPaint();
  /** eased per-region paint state: [tint rgba | state rgba] targets and current values, 0..1 */
  private paintTarget = new Float32Array(REGION_SLOTS * 8);
  private paintNow = new Float32Array(REGION_SLOTS * 8);
  private regionArea: (Structure | undefined)[] = [];
  private regionLobe: (Structure | undefined)[] = [];
  private cortexGhost = false;
  /** the texture is behind `paintNow` and must be uploaded even if nothing moves */
  private paintStale = true;
  private time = 0;
  private anchorCache = new Map<string, Anchor>();
  private static instance: Promise<BrainModel> | null = null;

  static load(onProgress?: (p: number) => void): Promise<BrainModel> {
    if (!this.instance) this.instance = new BrainModel().build(onProgress);
    return this.instance;
  }

  private async build(onProgress?: (p: number) => void): Promise<BrainModel> {
    const files = ['cortex.glb', 'subcortical.glb', 'cerebellum.glb', 'brainstem.glb'];
    let done = 0;
    const scenes = await Promise.all(
      files.map((f) => loadGLB(f).then((s) => { onProgress?.(++done / files.length); return s; })),
    );
    const meshes: THREE.Mesh[] = [];
    for (const s of scenes) s.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    // the hypothalamus is tiny and absent from the atlas: add a small sculpted pair
    for (const [hemi, sx] of [['lh', 1], ['rh', -1]] as const) {
      const g = new THREE.SphereGeometry(1, 20, 14);
      g.scale(0.42, 0.42, 0.62);
      g.translate(sx * 0.48, -1.05, -0.15);
      const m = new THREE.Mesh(g);
      m.name = `sub-${hemi}-hypothalamus`;
      meshes.push(m);
    }

    const owner = new Map<string, Structure>();
    for (const s of [...AREAS, ...DEEP]) for (const stem of s.meshes) owner.set(stem, s);
    APARC.forEach((name, r) => {
      const area = owner.get(`ctx-${name}`);
      this.regionArea[r] = area;
      this.regionLobe[r] = area?.kind === 'area' ? structureById.get(area.parent!) : undefined;
    });
    FUNCTIONS.forEach((f, i) => { this.regionArea[FN0 + i] = f; this.regionLobe[FN0 + i] = structureById.get(f.parent!); });

    for (const mesh of meshes) {
      const name = (mesh.name || mesh.parent?.name || '').replace(/_\d+$/, '');
      if (name === 'ctx-lh' || name === 'ctx-rh') {
        this.addCortexHemi(mesh, name === 'ctx-lh' ? 'lh' : 'rh');
        continue;
      }
      const m = /^(bur|sub|cb|bs)-(?:(lh|rh)-)?(.+)$/.exec(name);
      if (!m) continue;
      const buried = m[1] === 'bur';
      if (buried) m[1] = 'ctx';
      let stem = `${m[1]}-${m[3]}`;
      let hemi: Part['hemi'] = (m[2] as 'lh' | 'rh') ?? 'mid';
      // the cerebellum is one closed surface split into three patches: always show it whole
      if (m[1] === 'cb') { stem = name; hemi = 'mid'; }
      const cortex = false as boolean;
      const area = owner.get(stem);
      const lobe = area?.kind === 'area' ? structureById.get(area.parent!) : undefined;
      const geometry = mesh.geometry;
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: cortex && !!geometry.attributes.color,
        roughness: 0.42,
        metalness: 0.0,
        clippingPlanes: [this.clipPlane],
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0,
      });
      addRim(material);
      if (m[1] === 'cb') addFolia(material);
      const fresh = new THREE.Mesh(geometry, material);
      fresh.name = name;
      const centroid = geometry.boundingBox!.getCenter(new THREE.Vector3());
      const part: Part = {
        mesh: fresh, material, stem, hemi, cortex, buried, area, lobe, centroid,
        explodeDir: new THREE.Vector3(),
        targetColor: new THREE.Color(1, 1, 1), targetOpacity: 1, targetEmissive: 0, targetOffset: new THREE.Vector3(),
      };
      {
        // Back faces act as the "cut surface" when a clipping plane slices a closed shape:
        // drawn unlit and flat, they read as a filled cross-section.
        const capColor = cortex ? new THREE.Color(0xeadfce) : new THREE.Color(area?.color ?? '#cfc7bd').multiplyScalar(0.82);
        const cap = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({ color: capColor, side: THREE.BackSide, clippingPlanes: [this.clipPlane] }),
        );
        cap.visible = false;
        cap.raycast = () => {};
        fresh.add(cap);
        part.cap = cap;
      }
      {
        // Depth pre-pass: a translucent part first writes only depth, then draws its colour
        // where it is nearest. Each structure shows a single clean surface, and whatever was
        // drawn before it (deeper structures) shows faintly through.
        const pre = new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide, clippingPlanes: [this.clipPlane] }),
        );
        pre.visible = false;
        pre.renderOrder = cortex ? 3 : 1;
        pre.raycast = () => {};
        fresh.add(pre);
        part.prepass = pre;
      }
      fresh.userData.part = part;
      this.parts.push(part);
      if (!this.byStem.has(stem)) this.byStem.set(stem, []);
      this.byStem.get(stem)!.push(part);
      this.group.add(fresh);
    }

    // "Pull apart" lays the brain out like a dissection tray: the hemispheres slide open and the
    // deep structures line up between them in the order you would meet them going inwards.
    const LINEUP: Record<string, [number, number, number]> = {
      putamen: [6.6, 2.4, 2], pallidum: [6.4, -1.2, 2], amygdala: [5.6, -4.2, 3], hippocampus: [3.2, -4.4, 3],
      caudate: [3.6, 4, 2], accumbens: [4.6, 1.2, 3], ventricle: [1.2, 6.8, 0], thalamus: [1.8, 2.6, 3], hypothalamus: [1.2, 0.8, 4],
    };
    for (const p of this.parts) {
      const side = p.hemi === 'lh' ? 1 : p.hemi === 'rh' ? -1 : 0;
      if (p.ctx || p.buried) p.explodeDir.set(side * 11, 0, 0);
      else if (p.stem.startsWith('cb')) p.explodeDir.set(0, -1.6, -2);
      else if (p.stem.startsWith('bs')) p.explodeDir.set(0, -4.4 - (p.stem === 'bs-medulla' ? 2.8 : p.stem === 'bs-pons' ? 1.4 : 0), 1);
      else {
        const o = LINEUP[p.stem.replace('sub-', '')] ?? [2, 0, 0];
        p.explodeDir.set(side * o[0], o[1], o[2]);
      }
    }
    onTheme((light) => {
      this.light = light;
      setGlowBlend(this.glass, light);
      this.glass.uniforms.uLight.value = light ? 1 : 0;
      this.glass.uniforms.uColor.value.set(light ? this.glassLight : this.glassDark);
      brainRim.strength.value = light ? 0.1 : 0.3;
      const u = this.paint.uniforms;
      u.uRim.value = light ? 0.06 : 0.2;
      u.uMuted.value.set(light ? '#bdb9bb' : '#77747a');
      u.uOutline.value.set(light ? '#3a2f2c' : '#fff6ef');
      GREY.set(light ? '#b4b9c6' : '#8b8f9a');
      DARK.set(light ? '#a3a9b8' : '#596072');
      DIM.set(light ? '#b9bdc9' : '#6d7282');
      this.dirty = true;
    });
    this.refresh(true);
    return this;
  }

  /** turn one hemisphere's atlas mesh into a single paintable surface */
  private addCortexHemi(src: THREE.Mesh, hemi: 'lh' | 'rh') {
    const g = src.geometry;
    const index = g.index!;
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const col = g.attributes.color;
    const tris = index.count / 3;
    const positions = new Float32Array(tris * 9);
    const normals = new Float32Array(tris * 9);
    const regions = new Float32Array(tris * 9);
    const bary = new Float32Array(tris * 9);
    const shade = new Float32Array(tris * 6);
    const cornerRegion = new Uint8Array(tris * 3);
    const cornerFunction = new Uint8Array(tris * 3);
    const vertexRegion = new Uint8Array(pos.count);
    const scale = col.normalized ? 255 : 1;
    for (let i = 0; i < pos.count; i++) vertexRegion[i] = Math.round(col.getX(i) * scale);
    const shadeScale = col.normalized ? 1 : 1 / 255;
    for (let t = 0; t < tris; t++) {
      const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)];
      const r = ids.map((i) => vertexRegion[i]);
      for (let k = 0; k < 3; k++) {
        const i = ids[k], o = t * 9 + k * 3;
        positions[o] = pos.getX(i); positions[o + 1] = pos.getY(i); positions[o + 2] = pos.getZ(i);
        normals[o] = nor.getX(i); normals[o + 1] = nor.getY(i); normals[o + 2] = nor.getZ(i);
        regions[o] = r[0]; regions[o + 1] = r[1]; regions[o + 2] = r[2];
        bary[o + k] = 1;
        shade[t * 6 + k * 2] = col.getY(i) * shadeScale;
        shade[t * 6 + k * 2 + 1] = col.getZ(i) * shadeScale;
        cornerRegion[t * 3 + k] = r[k];
        const fn = Math.round(col.getW(i) * scale);
        cornerFunction[t * 3 + k] = fn > 0 && fn <= FUNCTIONS.length ? FN0 + fn - 1 : r[k];
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('aRegions', new THREE.BufferAttribute(regions, 3));
    geometry.setAttribute('aBary', new THREE.BufferAttribute(bary, 3));
    geometry.setAttribute('aShade', new THREE.BufferAttribute(shade, 2));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    // per-region bookkeeping, plus an invisible sub-mesh per region so other code can still
    // look regions up by name ("ctx-lh-precentral") and sample points on them
    const info: CortexHemi['regions'] = [];
    for (let r = 0; r < REGIONS; r++) {
      const corners = r < FN0 ? cornerRegion : cornerFunction;
      const remap = new Map<number, number>();
      const rp: number[] = [], rn: number[] = [], ri: number[] = [];
      const box = new THREE.Box3();
      for (let t = 0; t < tris; t++) {
        if (corners[t * 3] !== r) continue;
        for (let k = 0; k < 3; k++) {
          const i = index.getX(t * 3 + k);
          let j = remap.get(i);
          if (j === undefined) {
            j = rp.length / 3;
            remap.set(i, j);
            rp.push(pos.getX(i), pos.getY(i), pos.getZ(i));
            rn.push(nor.getX(i), nor.getY(i), nor.getZ(i));
            box.expandByPoint(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
          }
          ri.push(j);
        }
      }
      info.push({ box, anchor: new THREE.Vector3(), normal: new THREE.Vector3(), count: rp.length / 3 });
      if (!rp.length) continue;
      const sub = new THREE.BufferGeometry();
      sub.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
      sub.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3));
      sub.setIndex(ri);
      sub.computeBoundingBox();
      const proxy = new THREE.Mesh(sub);
      proxy.name = r < FN0 ? `ctx-${hemi}-${APARC[r]}` : `fn-${hemi}-${FUNCTIONS[r - FN0].id}`;
      proxy.visible = false;
      proxy.raycast = () => {};
      this.solids.push({ mesh: proxy, region: r, hemi });
      this.group.add(proxy);
      this.regionProxy.set(`${hemi}-${r}`, sub);
    }

    const material = createCortexMaterial(this.paint, this.clipPlane) as unknown as THREE.MeshStandardMaterial;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `ctx-${hemi}`;
    const part: Part = {
      mesh, material, stem: `ctx-${hemi}`, hemi, cortex: true,
      centroid: geometry.boundingBox!.getCenter(new THREE.Vector3()),
      explodeDir: new THREE.Vector3(),
      targetColor: new THREE.Color(1, 1, 1), targetOpacity: 1, targetEmissive: 0, targetOffset: new THREE.Vector3(),
      ctx: { cornerRegion, sets: { anatomy: cornerRegion, functions: cornerFunction }, regions: info },
    };
    const cap = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color: 0xeadfce, side: THREE.BackSide, clippingPlanes: [this.clipPlane] }),
    );
    cap.visible = false;
    cap.raycast = () => {};
    mesh.add(cap);
    part.cap = cap;
    const pre = new THREE.Mesh(geometry, createCortexDepthMaterial(this.paint, this.clipPlane));
    pre.visible = false;
    pre.renderOrder = 3;
    pre.raycast = () => {};
    mesh.add(pre);
    part.prepass = pre;
    mesh.userData.part = part;
    this.parts.push(part);
    this.group.add(mesh);
  }

  /** atlas region ids (0–35) that make up a cortical structure */
  private regionsOf(id: string): number[] {
    const s = structureById.get(id);
    if (!s) return [];
    const out: number[] = [];
    APARC.forEach((name, r) => { if (s.meshes.includes(`ctx-${name}`)) out.push(r); });
    FUNCTIONS.forEach((f, i) => { if (f.id === id) out.push(FN0 + i); });
    return out;
  }

  private structureBox(id: string, hemi: 'lh' | 'rh' | 'both'): THREE.Box3 {
    const box = new THREE.Box3();
    this.partsOf(id)
      .filter((p) => hemi === 'both' || p.hemi === hemi || p.hemi === 'mid')
      .forEach((p) => box.union(p.mesh.geometry.boundingBox!));
    const regions = this.regionsOf(id);
    if (regions.length) {
      for (const p of this.parts) {
        if (!p.ctx || (hemi !== 'both' && p.hemi !== hemi)) continue;
        for (const r of regions) if (p.ctx.regions[r].count) box.union(p.ctx.regions[r].box);
      }
    }
    return box;
  }

  /**
   * A point on the surface of a structure with its outward direction — where a label's
   * leader line should touch. Cortical structures use the surface vertex nearest their centre.
   */
  anchorOf(id: string, hemi: 'lh' | 'rh' = 'lh'): Anchor | null {
    const key = `${id}:${hemi}`;
    const hit = this.anchorCache.get(key);
    if (hit) return hit;
    const regions = this.regionsOf(id);
    let anchor: Anchor | null = null;
    if (regions.length) {
      const geos = regions.map((r) => this.regionProxy.get(`${hemi}-${r}`)).filter(Boolean) as THREE.BufferGeometry[];
      const centre = new THREE.Vector3();
      const p = new THREE.Vector3(), q = new THREE.Vector3();
      let n = 0;
      // lobes wrap onto the inner face; label them on the outside when they have one
      for (const outer of [true, false]) {
        if (n > 40) break;
        centre.set(0, 0, 0); n = 0;
        for (const g of geos) {
          const a = g.attributes.position, nn = g.attributes.normal;
          for (let i = 0; i < a.count; i += 3) {
            p.fromBufferAttribute(a, i);
            if (outer && q.fromBufferAttribute(nn, i).dot(p.clone().sub(this.center).normalize()) < 0.55) continue;
            centre.add(p); n++;
          }
        }
      }
      if (n) {
        centre.divideScalar(n);
        let best = Infinity;
        const v = new THREE.Vector3(), nn = new THREE.Vector3();
        anchor = { position: new THREE.Vector3(), normal: new THREE.Vector3() };
        for (const g of geos) {
          const a = g.attributes.position, b = g.attributes.normal;
          for (let i = 0; i < a.count; i++) {
            v.fromBufferAttribute(a, i);
            nn.fromBufferAttribute(b, i);
            // prefer points on the outward-facing crown of a fold over ones buried in a sulcus
            const outward = nn.dot(v.clone().sub(this.center).normalize());
            const d = v.distanceToSquared(centre) + (1 - outward) * 2.5;
            if (d < best) { best = d; anchor.position.copy(v); anchor.normal.copy(nn); }
          }
        }
      }
    } else {
      const box = this.structureBox(id, hemi);
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3());
        // the cerebellum peeks out from under the cortex: point at the part that shows
        const cb = this.partsOf(id).filter((p) => p.stem === `cb-${hemi}`);
        if (cb.length) {
          const pull = new THREE.Vector3(hemi === 'lh' ? 0.75 : -0.75, -0.35, -0.55), v = new THREE.Vector3();
          let best = -Infinity;
          const a = cb[0].mesh.geometry.attributes.position;
          for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); const d = v.dot(pull); if (d > best) { best = d; c.copy(v); } }
        }
        anchor = { position: c, normal: c.clone().sub(this.center).normalize() };
      }
    }
    if (anchor) this.anchorCache.set(key, anchor);
    return anchor;
  }

  /** how far a structure has moved from its resting place ("Pull apart") */
  offsetOf(id: string, hemi: 'lh' | 'rh' = 'lh'): THREE.Vector3 {
    const own = this.partsOf(id);
    const p = own.find((q) => q.hemi === hemi) ?? own.find((q) => q.hemi === 'mid') ?? this.parts.find((q) => q.ctx && q.hemi === hemi);
    return p ? p.mesh.position : new THREE.Vector3();
  }

  /** the lowest point of a structure in its current pose, where a caption can hang */
  captionOf(id: string, hemi: 'lh' | 'rh'): THREE.Vector3 {
    const box = this.structureBox(id, hemi);
    const c = box.getCenter(new THREE.Vector3());
    c.y = box.min.y;
    return c.add(this.offsetOf(id, hemi));
  }

  /** true when the structure is currently drawn (not hidden, isolated away, or on a hidden hemisphere) */
  isShown(id: string): boolean {
    const v = this.view;
    if (v.hidden.includes(id)) return false;
    const s = structureById.get(id);
    if (!s) return false;
    if (s.parent && v.hidden.includes(s.parent)) return false;
    if (v.isolated && v.isolated !== id && v.isolated !== s.parent) {
      const iso = structureById.get(v.isolated);
      if (!(iso?.kind === 'area' && iso.parent === id)) return false;
    }
    return true;
  }

  setView(patch: Partial<BrainView>) {
    Object.assign(this.view, patch);
    this.dirty = true;
  }

  resetView(patch: Partial<BrainView> = {}) {
    this.view = { ...DEFAULT_VIEW, ...patch };
    this.dirty = true;
  }

  /** structure a part belongs to at the current granularity */
  private structureOf(p: Part): Structure | undefined {
    return p.area;
  }

  private partsOf(id: string): Part[] {
    const s = structureById.get(id);
    if (!s) return [];
    return s.meshes.flatMap((stem) => this.byStem.get(stem) ?? []);
  }

  /** world-space centre of a structure (both hemispheres → the left one, for a readable anchor) */
  centroidOf(id: string, hemi: 'lh' | 'rh' | 'both' = 'both'): THREE.Vector3 {
    const key = `${id}:${hemi}`;
    const hit = this.centroidCache.get(key);
    if (hit) return hit.clone();
    const box = this.structureBox(id, hemi);
    const c = box.isEmpty() ? this.center.clone() : box.getCenter(new THREE.Vector3());
    this.centroidCache.set(key, c);
    return c.clone();
  }

  /** bounding radius of a structure, for framing the camera */
  radiusOf(id: string): number {
    const box = this.structureBox(id, 'both');
    return box.isEmpty() ? 8 : box.getSize(new THREE.Vector3()).length() / 2;
  }

  /** structure a cortex region belongs to at the current granularity */
  private regionStructure(r: number): Structure | undefined {
    const lobe = this.regionLobe[r];
    if (r >= FN0) return this.regionArea[r];
    return lobe && (this.view.granularity === 'lobes' || this.functionsOn) ? lobe : this.regionArea[r];
  }

  pick(ray: THREE.Raycaster): { id: string; point: THREE.Vector3 } | null {
    const visible = this.parts.filter((p) => p.mesh.visible).map((p) => p.mesh);
    const hits = ray.intersectObjects(visible, false);
    let fallback: { id: string; point: THREE.Vector3 } | null = null;
    for (const h of hits) {
      if (this.clipPlane.distanceToPoint(h.point) < 0) continue;
      const part = h.object.userData.part as Part;
      if (part.ctx) {
        if (this.view.glass || part.targetOpacity <= 0.4 || h.faceIndex == null) continue;
        // nearest corner of the hit triangle decides the region, exactly as the shader does
        const b = (h as unknown as { barycoord?: THREE.Vector3 }).barycoord;
        const k = b ? (b.x >= b.y && b.x >= b.z ? 0 : b.y >= b.z ? 1 : 2) : 0;
        const r = part.ctx.cornerRegion[h.faceIndex * 3 + k];
        const o = r * 8;
        if (this.paintTarget[o + 5] < 0.5 || this.paintTarget[o + 6] < 0.5) continue; // hidden or ghosted
        const s = this.regionStructure(r);
        if (s) return { id: s.id, point: h.point };
        continue;
      }
      const s = this.structureOf(part);
      if (!s) continue;
      if (part.targetOpacity > 0.4) return { id: s.id, point: h.point };
      if (!fallback && part.targetOpacity > 0.05) fallback = { id: s.id, point: h.point };
    }
    return fallback;
  }

  /** true while the cortex is divided by function rather than by anatomy */
  private functionsOn = false;

  /** switch every hemisphere to the label set that can show what is being asked for */
  private chooseLabels(focus: Set<string>) {
    const v = this.view;
    const asked = [...focus, v.hovered, v.isolated, ...v.hidden].filter((x): x is string => !!x);
    const on = asked.some(isFunction) || v.granularity === 'functions' || (v.look === 'functions' && !asked.some((id) => structureById.get(id)?.kind === 'area'));
    if (on === this.functionsOn) return;
    this.functionsOn = on;
    for (const p of this.parts) {
      if (!p.ctx) continue;
      const src = p.ctx.cornerRegion = on ? p.ctx.sets.functions : p.ctx.sets.anatomy;
      const attr = p.mesh.geometry.attributes.aRegions as THREE.BufferAttribute;
      const out = attr.array as Float32Array;
      for (let t = 0; t < src.length; t += 3) for (let k = 0; k < 9; k++) out[t * 3 + k] = src[t + (k % 3)];
      attr.needsUpdate = true;
    }
  }

  /** the point of a cortical area closest to a target, preferring the top of a fold over a groove */
  pointOn(id: string, hemi: 'lh' | 'rh', target: THREE.Vector3): THREE.Vector3 | null {
    let best = Infinity;
    const out = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
    for (const r of this.regionsOf(id)) {
      const g = this.regionProxy.get(`${hemi}-${r}`);
      if (!g) continue;
      const a = g.attributes.position, b = g.attributes.normal;
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i);
        const d = v.distanceToSquared(target) + (1 - n.fromBufferAttribute(b, i).dot(v.clone().sub(this.center).normalize())) * 0.12;
        if (d < best) { best = d; out.copy(v); }
      }
    }
    return best < Infinity ? out : null;
  }

  /** glowing points on the cortex */
  setSpots(spots: { at: [number, number, number]; r: number }[], color: string) {
    const u = this.paint.uniforms;
    u.uSpotColor.value.set(color);
    u.uSpots.value.forEach((s, i) => (spots[i] ? s.set(...spots[i].at, spots[i].r) : s.set(0, 0, 0, 0)));
  }

  private refresh(immediate = false) {
    const v = this.view;
    const focusIds = new Set<string>([...v.highlight, ...v.paint]);
    if (v.selected) focusIds.add(v.selected);
    const focusParts = new Set([...focusIds].flatMap((id) => this.partsOf(id)));
    this.chooseLabels(focusIds);
    const hovParts = new Set(v.hovered ? this.partsOf(v.hovered) : []);
    const hasFocus = focusIds.size > 0;
    // a deep structure in focus: fade the cortex to a ghost so it can be seen
    const focusDeep = [...focusIds].some((id) => {
      const k = structureById.get(id)?.kind;
      if (v.highlight.length) return true;
      if (this.partsOf(id).some((p) => p.buried) && this.regionsOf(id).length === 1) return true;
      return k !== 'lobe' && k !== 'area' && k !== 'fiber';
    });
    const lit = new Set(v.lit.flatMap((id) => this.partsOf(id)));
    const shown = (s?: Structure) => !!s && this.isShown(s.id);
    const opened = v.cortexOpacity < 0.97 || !v.showLeft || !v.showRight || v.clipAxis !== 'none' || v.explode > 0.02
      || v.hidden.length > 0 || !!v.isolated;

    // clipping plane
    const span: Record<ClipAxis, [THREE.Vector3, number]> = {
      none: [new THREE.Vector3(-1, 0, 0), 1e3],
      sagittal: [new THREE.Vector3(-1, 0, 0), v.clipPos * 7.2],
      coronal: [new THREE.Vector3(0, 0, -1), v.clipPos * 9 - 1.6],
      axial: [new THREE.Vector3(0, -1, 0), v.clipPos * 6.5 + 1.2],
    };
    const [n, c] = span[v.clipAxis];
    this.clipPlane.normal.copy(n);
    this.clipPlane.constant = c;
    const clipping = v.clipAxis !== 'none';

    // ---- cortex: one paint entry per atlas region
    const T = this.paintTarget;
    let ghost = false;
    const plain = v.look === 'natural' || (v.look === 'functions' && !this.functionsOn);
    for (let r = 0; r < REGIONS; r++) {
      const area = this.regionArea[r], lobe = this.regionLobe[r];
      const inFocus = (!!area && focusIds.has(area.id)) || (!!lobe && focusIds.has(lobe.id));
      const hovered = !!v.hovered && (area?.id === v.hovered || lobe?.id === v.hovered);
      // colour: an area in focus shows its own colour, otherwise follow the chosen map
      const byArea = (!!area && focusIds.has(area.id)) || (hovered && area?.id === v.hovered) || v.look === 'areas' || (v.look === 'functions' && r >= FN0) || !lobe;
      tmpC.set((byArea ? area?.color : lobe?.color) ?? '#cfc7bd');
      const bare = plain || (v.look === 'functions' && r < FN0);
      let strength = bare ? 0 : 1;
      if (hovered) strength = Math.max(strength, 0.62);
      if (inFocus) strength = 1;
      // the cut medial face and the corpus callosum are white matter: always pale
      if (!lobe && !inFocus && !hovered && bare) { tmpC.set('#eadfd2'); strength = 0.78; }
      // region 0 is the atlas's blank inner wall: leave it open so the deep structures show from inside
      const visible = r === 0 ? false : lobe ? shown(lobe) && shown(area) : shown(area);
      const alpha = focusDeep && !inFocus ? 0.16 : 1;
      if (alpha < 1) ghost = true;
      const o = r * 8;
      T[o] = tmpC.r; T[o + 1] = tmpC.g; T[o + 2] = tmpC.b; T[o + 3] = strength;
      T[o + 4] = hasFocus && !inFocus && !(v.paint.length && focusIds.size === v.paint.length) ? (plain ? 0.4 : 0.78) : 0;
      T[o + 5] = visible ? 1 : 0;
      T[o + 6] = alpha;
      T[o + 7] = inFocus || hovered ? 1 : 0;
    }
    this.cortexGhost = ghost;
    for (const s of this.solids) {
      const area = this.regionArea[s.region], lobe = this.regionLobe[s.region];
      const lit = !v.glass && ghost && ((!!area && focusIds.has(area.id)) || (!!lobe && focusIds.has(lobe.id)));
      s.mesh.visible = lit && (s.hemi === 'lh' ? v.showLeft : v.showRight);
      if (!s.mesh.visible) continue;
      if (!s.mesh.userData.ready) {
        s.mesh.material = new THREE.MeshStandardMaterial({ roughness: 0.45, side: THREE.DoubleSide, clippingPlanes: [this.clipPlane] });
        s.mesh.userData.ready = true;
      }
      const m = s.mesh.material as THREE.MeshStandardMaterial;
      m.color.set(area!.color);
      m.emissive.set(area!.color);
      m.emissiveIntensity = this.light ? 0.05 : 0.18;
    }
    this.paint.uniforms.uSeam.value = 1;
    if (immediate) { this.paintNow.set(T); this.paintStale = true; }

    for (const p of this.parts) {
      const hemiVisible = p.hemi === 'lh' ? v.showLeft : p.hemi === 'rh' ? v.showRight : true;
      let opacity = hemiVisible ? 1 : 0;
      let emissive = 0;
      const useGlass = v.glass && p.cortex;

      if (p.ctx) {
        // the top of the slider range snaps to fully solid; slices are always shown solid
        const solid = v.cortexOpacity > 0.97 || (clipping && v.cortexOpacity > 0.8);
        opacity *= solid ? 1 : v.cortexOpacity;
        if (v.glass) opacity = hemiVisible ? 1 : 0;
        tmpC.set('#ffffff');
      } else {
        const s = this.structureOf(p);
        tmpC.set(s?.color ?? '#cfc7bd');
        const inFocus = focusParts.has(p);
        // outside structures share the cortex's tissue tone until the colour map is switched on
        if ((v.look === 'natural' || v.look === 'functions') && !inFocus && !hovParts.has(p)) {
          if (p.stem.startsWith('cb')) tmpC.copy(TISSUE_CB);
          else if (p.stem.startsWith('bs')) tmpC.copy(TISSUE_BS);
          // deep structures keep their colours only when the view is opened up to show them
          else if (!opened && !hasFocus) tmpC.copy(TISSUE_DEEP);
        }
        if (!clipping) opacity *= DEEP_OPACITY;
        if (hasFocus && !inFocus) tmpC.lerp(focusDeep ? DARK : GREY, focusDeep ? 0.8 : 0.6);
        if (inFocus) {
          // on the pale stage a glow only bleaches the colour; the dimmed neighbours do the highlighting
          emissive = this.light ? 0.04 : focusDeep ? 0.4 : 0.22;
          if (hemiVisible) opacity = 1;
        }
        if (hovParts.has(p) && !inFocus) emissive = this.light ? 0.07 : 0.14;
        // while a scenario plays, everything that is not involved steps back
        if (v.highlight.length && !inFocus) opacity *= p.stem.startsWith('sub') ? 0.12 : 0.22;
        // the cerebellum lies right over these: turn it to glass so they can be seen
        else if (!inFocus && p.stem.startsWith('cb') && [v.selected, ...v.highlight].some((f) => !!f && COVERED.has(f))) opacity *= 0.12;
        if (!shown(s)) opacity = 0;
        if (p.buried && !inFocus && v.isolated !== s?.id && v.isolated !== s?.parent) opacity = 0;
        if (v.glass) {
          if (lit.has(p)) { opacity = 0.95; emissive = this.light ? 0.05 : 0.35; }
          else { opacity *= 0.16; tmpC.lerp(GREY, 0.5); }
        }
      }

      p.targetColor.copy(tmpC);
      p.targetOpacity = opacity;
      p.targetEmissive = emissive;
      p.targetOffset.copy(p.explodeDir).multiplyScalar(v.explode);

      const want = useGlass ? this.glass : p.material;
      if (p.mesh.material !== want) p.mesh.material = want;
      if (p.cap) p.cap.visible = clipping && !useGlass && opacity > 0.98;
      // open patches (exploded lobes) should show their inner face; sliced solids use the cap instead
      const side = clipping ? THREE.FrontSide : THREE.DoubleSide;
      if (p.material.side !== side) { p.material.side = side; p.material.needsUpdate = true; }
      if (immediate) {
        if (!p.ctx) { p.material.color.copy(p.targetColor); p.material.emissiveIntensity = emissive; }
        p.material.opacity = opacity;
        p.mesh.position.copy(p.targetOffset);
        this.applyOpacity(p);
      }
    }
    this.dirty = false;
  }

  private applyOpacity(p: Part) {
    const o = p.material.opacity;
    const transparent = o < 0.985 || (!!p.ctx && this.cortexGhost);
    if (p.material.transparent !== transparent) {
      p.material.transparent = transparent;
      p.material.depthWrite = !transparent;
      p.material.depthFunc = THREE.LessEqualDepth;
      p.material.needsUpdate = true;
    }
    // no pre-pass while a part fades out, or it would hide what is behind it on the way
    if (p.prepass) p.prepass.visible = transparent && o > 0.012 && p.targetOpacity > 0.012 && p.mesh.material !== this.glass;
    p.mesh.visible = o > 0.012 || p.mesh.material === this.glass && p.targetOpacity > 0;
    p.mesh.renderOrder = transparent ? (p.cortex ? 4 : 2) : 0;
  }

  update(dt: number) {
    if (this.dirty) this.refresh();
    this.time += dt;
    const k = 1 - Math.exp(-dt * 9);

    // ease the per-region paint and upload it
    const now = this.paintNow, target = this.paintTarget;
    const tint = this.paint.tintData, state = this.paint.stateData;
    let changed = this.paintStale;
    this.paintStale = false;
    for (let i = 0; i < REGIONS * 8; i++) {
      const d = target[i] - now[i];
      if (d === 0) continue;
      // visibility snaps, everything else eases; colours of unpainted regions jump so they never flash
      const slot = i % 8;
      const snap = slot === 5 || (slot < 3 && now[i - slot + 3] < 0.02) || Math.abs(d) < 0.004;
      now[i] = snap ? target[i] : now[i] + d * k;
      changed = true;
    }
    if (changed) {
      for (let r = 0; r < REGIONS; r++) {
        const o = r * 8, q = r * 4;
        tint[q] = now[o] * 255; tint[q + 1] = now[o + 1] * 255; tint[q + 2] = now[o + 2] * 255; tint[q + 3] = now[o + 3] * 255;
        state[q] = now[o + 4] * 255; state[q + 1] = now[o + 5] * 255; state[q + 2] = now[o + 6] * 255; state[q + 3] = now[o + 7] * 255;
      }
      this.paint.tint.needsUpdate = this.paint.state.needsUpdate = true;
    }
    // highlighted regions breathe gently so a scenario step draws the eye
    const pulsing = this.view.highlight.length > 0;
    const pulse = pulsing ? (this.light ? 0.05 : 0.16) * (0.5 + 0.5 * Math.sin(this.time * 4.2)) : 0;
    this.paint.uniforms.uPulse.value += (pulse - this.paint.uniforms.uPulse.value) * Math.min(1, k * 2);


    for (const p of this.parts) {
      const m = p.material;
      if (p.ctx) {
        p.mesh.position.lerp(p.targetOffset, k);
      } else {
        m.color.lerp(p.targetColor, k);
        m.emissive.copy(m.color);
        const breathe = pulsing && p.targetEmissive > 0.2 ? 0.12 * Math.sin(this.time * 4.2) : 0;
        m.emissiveIntensity += (p.targetEmissive + breathe - m.emissiveIntensity) * k;
        p.mesh.position.lerp(p.targetOffset, k);
      }
      if (Math.abs(m.opacity - p.targetOpacity) > 0.002) {
        m.opacity += (p.targetOpacity - m.opacity) * k;
        if (Math.abs(m.opacity - p.targetOpacity) <= 0.002) m.opacity = p.targetOpacity;
      }
      this.applyOpacity(p);
    }
  }
}
