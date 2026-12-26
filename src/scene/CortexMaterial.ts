import * as THREE from 'three';

/** number of texels in the per-region state textures (Desikan–Killiany has 36 ids, 0–35) */
export const REGION_SLOTS = 64;

/**
 * Shared, animated state for painting the cortex per pixel.
 *
 * `tint`  — one RGBA texel per region: rgb = paint colour, a = how strongly it replaces tissue.
 * `state` — one RGBA texel per region: r = muted amount, g = visible (0/255), b = alpha, a = outlined.
 */
export class CortexPaint {
  readonly tintData = new Uint8Array(REGION_SLOTS * 4);
  readonly stateData = new Uint8Array(REGION_SLOTS * 4);
  readonly tint = new THREE.DataTexture(this.tintData, REGION_SLOTS, 1, THREE.RGBAFormat);
  readonly state = new THREE.DataTexture(this.stateData, REGION_SLOTS, 1, THREE.RGBAFormat);

  readonly uniforms = {
    uTint: { value: this.tint as THREE.Texture },
    uState: { value: this.state as THREE.Texture },
    uGyrus: { value: new THREE.Color('#d8a898') },
    uSulcus: { value: new THREE.Color('#7a4f4c') },
    uMuted: { value: new THREE.Color('#8f8a8c') },
    uOutline: { value: new THREE.Color('#ffffff') },
    uSeam: { value: 0.0 },
    uPulse: { value: 0.0 },
    uRim: { value: 0.22 },
    uRimColor: { value: new THREE.Color('#ffe9df') },
  };

  constructor() {
    for (const t of [this.tint, this.state]) {
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = THREE.NoColorSpace;
    }
    this.stateData.fill(255);
    for (let i = 0; i < REGION_SLOTS; i++) { this.stateData[i * 4] = 0; this.stateData[i * 4 + 3] = 0; }
    this.tint.needsUpdate = this.state.needsUpdate = true;
  }
}

const REGION_GLSL = /* glsl */ `
  // The three corner regions of this triangle and the barycentric position inside it.
  // The pixel belongs to the region of its nearest corner, which turns the atlas's
  // per-vertex labels into smooth borders instead of a saw-tooth along triangle edges.
  vec3 cxB = vBary;
  float cxR1 = vRegions.x; float cxB1 = cxB.x; float cxR2 = vRegions.y; float cxB2 = cxB.y;
  if (cxB.y > cxB1) { cxR2 = cxR1; cxB2 = cxB1; cxR1 = vRegions.y; cxB1 = cxB.y; }
  if (cxB.z > cxB1) { cxR2 = cxR1; cxB2 = cxB1; cxR1 = vRegions.z; cxB1 = cxB.z; }
  else if (cxB.z > cxB2) { cxR2 = vRegions.z; cxB2 = cxB.z; }
  float cxEdge = cxB1 - cxB2;
  float cxPx = cxEdge / max(fwidth(cxEdge), 1e-5);
  vec4 cxS1 = texelFetch(uState, ivec2(int(cxR1 + 0.5), 0), 0);
  vec4 cxS2 = texelFetch(uState, ivec2(int(cxR2 + 0.5), 0), 0);
  if (cxS1.g < 0.5) discard;
`;

/** physically shaded cortex: natural tissue by default, painted per region on demand */
export function createCortexMaterial(paint: CortexPaint, clipPlane: THREE.Plane): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0,
    clearcoat: 0.16,
    clearcoatRoughness: 0.5,
    sheen: 0.25,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#ffd9cf'),
    clippingPlanes: [clipPlane],
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, paint.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aRegions; attribute vec3 aBary; attribute vec2 aShade;
        varying vec3 vRegions; varying vec3 vBary; varying vec2 vShade;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRegions = aRegions; vBary = aBary; vShade = aShade;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uTint; uniform sampler2D uState;
        uniform vec3 uGyrus; uniform vec3 uSulcus; uniform vec3 uMuted; uniform vec3 uOutline;
        uniform float uSeam; uniform float uPulse; uniform float uRim; uniform vec3 uRimColor;
        varying vec3 vRegions; varying vec3 vBary; varying vec2 vShade;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        ${REGION_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // fold shading baked in the pipeline: x = depth below the brain's envelope, y = curvature
          // depth darkens the grooves; curvature adds the crisp edge where a gyrus rolls over
          float deep = smoothstep(0.0, 0.5, vShade.x);
          float crest = clamp((vShade.y - 0.5) * 2.6, -1.0, 1.0);
          float fold = clamp(1.0 - deep * 0.72 + crest * 0.45, 0.0, 1.0);
          fold = fold * fold * (3.0 - 2.0 * fold);
          vec3 tissue = mix(uSulcus, uGyrus, fold) * (0.97 + 0.06 * crest);
          float inFold = mix(0.5, 1.0, fold);
          // blend the two nearest regions across one pixel so borders are anti-aliased
          float w = clamp(0.5 + 0.5 * cxPx, 0.5, 1.0);
          vec4 t1 = texelFetch(uTint, ivec2(int(cxR1 + 0.5), 0), 0);
          vec4 t2 = texelFetch(uTint, ivec2(int(cxR2 + 0.5), 0), 0);
          vec3 c1 = mix(tissue, t1.rgb * inFold, t1.a);
          vec3 c2 = mix(tissue, t2.rgb * inFold, t2.a);
          c1 = mix(c1, uMuted * mix(0.55, 1.0, fold), cxS1.r);
          c2 = mix(c2, uMuted * mix(0.55, 1.0, fold), cxS2.r);
          vec3 col = mix(c2, c1, w);
          float differs = step(0.5, abs(cxR1 - cxR2));
          float line = differs * (1.0 - smoothstep(0.0, 1.3, cxPx));
          // fine dark seam between painted regions
          col *= 1.0 - line * uSeam * max(t1.a, t2.a) * 0.45;
          // bright outline around hovered / selected regions
          float edge = abs(cxS1.a - cxS2.a);
          col = mix(col, uOutline, line * edge * 0.3);
          diffuseColor.rgb = col;
          diffuseColor.a *= mix(cxS2.b, cxS1.b, w);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor + 0.25, roughnessFactor, clamp(1.0 - vShade.x * 1.9, 0.0, 1.0));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uRimColor * uRim * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * cxS1.a * uPulse;`);
  };
  return m;
}

/** depth-only twin of the cortex material: honours hidden regions and the clipping plane */
export function createCortexDepthMaterial(paint: CortexPaint, clipPlane: THREE.Plane): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uState: paint.uniforms.uState },
    clipping: true,
    clippingPlanes: [clipPlane],
    colorWrite: false,
    transparent: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_vertex>
      attribute vec3 aRegions; attribute vec3 aBary;
      varying vec3 vRegions; varying vec3 vBary;
      void main() {
        vRegions = aRegions; vBary = aBary;
        #include <begin_vertex>
        #include <project_vertex>
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <clipping_planes_pars_fragment>
      uniform sampler2D uState;
      varying vec3 vRegions; varying vec3 vBary;
      void main() {
        #include <clipping_planes_fragment>
        ${REGION_GLSL}
        gl_FragColor = vec4(0.0);
      }`,
  });
}

/** fine horizontal folia for the cerebellum: bends the shading normal and darkens the grooves */
export function addFolia(material: THREE.MeshStandardMaterial) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFoliaPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoliaPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFoliaPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float foliaPhase = vFoliaPos.y * 30.0 + sin(vFoliaPos.x * 2.2) * 1.3 + vFoliaPos.z * 6.0;
        float folia = sin(foliaPhase);
        diffuseColor.rgb *= 0.8 + 0.2 * smoothstep(-0.9, 0.4, folia);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (viewMatrix * vec4(0.0, 1.0, 0.3, 0.0)).xyz * cos(foliaPhase) * 0.3);`);
  };
}
