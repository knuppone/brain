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
    uGyrus: { value: new THREE.Color('#cd9187') },
    uSulcus: { value: new THREE.Color('#6a1b1c') },
    uMuted: { value: new THREE.Color('#8f8a8c') },
    uOutline: { value: new THREE.Color('#ffffff') },
    uVessel: { value: new THREE.Color('#8e2226') },
    uSeam: { value: 0.0 },
    uSpots: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uSpotColor: { value: new THREE.Color('#fff3c4') },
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

const NOISE_GLSL = /* glsl */ `
  float cxHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float cxNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return 2.0 * mix(
      mix(mix(cxHash(i), cxHash(i + vec3(1,0,0)), f.x), mix(cxHash(i + vec3(0,1,0)), cxHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(cxHash(i + vec3(0,0,1)), cxHash(i + vec3(1,0,1)), f.x), mix(cxHash(i + vec3(0,1,1)), cxHash(i + vec3(1,1,1)), f.x), f.y), f.z) - 1.0;
  }`;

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
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
    sheen: 0.3,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#ffd9cf'),
    clippingPlanes: [clipPlane],
  });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, paint.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aRegions; attribute vec3 aBary; attribute vec2 aShade;
        varying vec3 vRegions; varying vec3 vBary; varying vec2 vShade; varying vec3 vObj;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj = position; vRegions = aRegions; vBary = aBary; vShade = aShade;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uTint; uniform sampler2D uState;
        uniform vec3 uGyrus; uniform vec3 uSulcus; uniform vec3 uMuted; uniform vec3 uOutline;
        uniform float uSeam; uniform float uPulse; uniform float uRim; uniform vec3 uRimColor;
        uniform vec3 uVessel; uniform vec4 uSpots[6]; uniform vec3 uSpotColor;
        float cxSpot = 0.0;
        varying vec3 vRegions; varying vec3 vBary; varying vec2 vShade; varying vec3 vObj;
        ${NOISE_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        ${REGION_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // fold shading baked in the pipeline: x = depth below the brain's envelope, y = curvature
          // x = groove depth, y = height on the crown, both baked by the pipeline
          float fold = smoothstep(0.18, 0.88, vShade.y);
          // tissue is never one flat colour: broad blotches, then fine vessels that dive into the grooves
          float blotch = cxNoise(vObj * 1.1);
          vec3 tissue = mix(uSulcus, uGyrus, fold);
          tissue *= 1.0 + 0.16 * blotch;
          tissue = mix(tissue, uGyrus * vec3(1.12, 1.2, 1.18), 0.3 * smoothstep(0.75, 1.0, vShade.y));
          vec3 vp = vObj * 1.5 + 0.35 * vec3(cxNoise(vObj * 3.1), cxNoise(vObj * 3.1 + 7.0), blotch);
          float n1 = abs(cxNoise(vp)), n2 = abs(cxNoise(vp * 2.3 + 11.0));
          float vessel = (1.0 - smoothstep(0.012, 0.05, n1)) * 0.75 + (1.0 - smoothstep(0.01, 0.055, n2)) * 0.4 * smoothstep(0.22, 0.0, n1);
          vessel *= smoothstep(-0.25, 0.3, cxNoise(vObj * 0.8 + 3.0));
          tissue = mix(tissue, uVessel, clamp(vessel, 0.0, 1.0) * 0.5);
          // blend the two nearest regions across one pixel so borders are anti-aliased
          float w = clamp(0.5 + 0.5 * cxPx, 0.5, 1.0);
          vec4 t1 = texelFetch(uTint, ivec2(int(cxR1 + 0.5), 0), 0);
          vec4 t2 = texelFetch(uTint, ivec2(int(cxR2 + 0.5), 0), 0);
          // in the grooves the paint gives way to a deep warm shade of itself, never to grey
          vec3 p1 = pow(t1.rgb, vec3(1.12)), p2 = pow(t2.rgb, vec3(1.12));
          vec3 warm = vec3(0.42, 0.2, 0.2);
          vec3 c1 = mix(tissue, mix(p1 * warm * 0.5, p1, fold) * (1.0 + 0.1 * blotch) * (1.0 - 0.3 * vessel), t1.a);
          vec3 c2 = mix(tissue, mix(p2 * warm * 0.5, p2, fold) * (1.0 + 0.1 * blotch) * (1.0 - 0.3 * vessel), t2.a);
          c1 = mix(c1, uMuted * mix(0.25, 1.0, fold), cxS1.r);
          c2 = mix(c2, uMuted * mix(0.25, 1.0, fold), cxS2.r);
          vec3 col = mix(c2, c1, w);
          float differs = step(0.5, abs(cxR1 - cxR2));
          float line = differs * (1.0 - smoothstep(0.0, 1.3, cxPx));
          // fine dark seam between painted regions
          col *= 1.0 - line * uSeam * max(t1.a, t2.a) * 0.45;
          // bright outline around hovered / selected regions
          float edge = abs(cxS1.a - cxS2.a);
          col = mix(col, uOutline, line * edge * 0.3);
          for (int i = 0; i < 6; i++) {
            float sr = uSpots[i].w;
            if (sr > 0.0) cxSpot = max(cxSpot, 1.0 - smoothstep(sr * 0.55, sr, distance(vObj, uSpots[i].xyz)));
          }
          col = mix(col, uSpotColor, cxSpot * 0.85);
          diffuseColor.rgb = col;
          diffuseColor.a *= mix(cxS2.b, cxS1.b, w);
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // faint surface texture so highlights break up like moist tissue instead of plastic
          vec3 q = vObj * 9.0; float e = 0.12; float n0 = cxNoise(q);
          vec3 grad = vec3(cxNoise(q + vec3(e,0.,0.)), cxNoise(q + vec3(0.,e,0.)), cxNoise(q + vec3(0.,0.,e))) - n0;
          normal = normalize(normal - mat3(viewMatrix) * grad * 0.45);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float cxCrease = 1.0 - smoothstep(0.0, 0.42, vShade.y);
        roughnessFactor = mix(roughnessFactor, 0.95, cxCrease);`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        // no light reaches the bottom of a tight groove
        float cxOcc = mix(0.16, 1.0, smoothstep(0.1, 0.8, vShade.y));
        reflectedLight.directDiffuse *= cxOcc;
        reflectedLight.directSpecular *= cxOcc * cxOcc;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect *= cxOcc * cxOcc;
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= cxOcc;
        reflectedLight.indirectSpecular *= cxOcc * cxOcc;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= cxOcc * cxOcc;
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += smoothstep(0.3, 0.8, vShade.y) * uRimColor * uRim * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * cxS1.a * uPulse;
        totalEmissiveRadiance += uSpotColor * cxSpot * 0.55;`);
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
        // leaflets fan out from the stalk that joins the cerebellum to the brainstem
        vec2 fo = vec2(vFoliaPos.y + 2.5, -(vFoliaPos.z + 3.4));
        float foAng = atan(fo.x, fo.y) + 0.035 * sin(vFoliaPos.x * 1.7) + 0.05 * abs(vFoliaPos.x) * 0.35;
        float leaf = abs(sin(foAng * 34.0));
        float lobule = abs(sin(foAng * 5.0 + 0.6));
        float folia = smoothstep(0.0, 0.55, leaf) * smoothstep(0.0, 0.16, lobule);
        diffuseColor.rgb *= mix(vec3(0.2, 0.13, 0.13), vec3(1.0), folia);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 foT = normalize(vec3(0.0, fo.y, fo.x));
        normal = normalize(normal + mat3(viewMatrix) * foT * cos(foAng * 34.0) * sign(sin(foAng * 34.0)) * -0.45);`);
  };
}
