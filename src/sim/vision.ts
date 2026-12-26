/** The calculations behind the vision lab, free of drawing and 3D so that they can be tested. */

export type Lesion = 'none' | 'v1' | 'v4' | 'mt';

/** brightness of each pixel, 0–1 */
export function luminance(rgba: Uint8ClampedArray, out: Float32Array): Float32Array {
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]) / 255;
  return out;
}

/** three-pass box blur, close to a Gaussian */
export function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = src.slice(), b = new Float32Array(src.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[y * w + x] = s / (2 * r + 1);
        s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s / (2 * r + 1);
        s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

/** what a centre-surround cell signals: its spot minus its neighbourhood */
export function centreSurround(lum: Float32Array, w: number, h: number): Float32Array {
  const near = blur(lum, w, h, 1), far = blur(lum, w, h, 4);
  for (let i = 0; i < near.length; i++) near[i] -= far[i];
  return near;
}

/** strength and angle (0–π, 0 = horizontal line, π/2 = upright) of the edge at every pixel */
export function edges(lum: Float32Array, w: number, h: number): { strength: Float32Array; angle: Float32Array } {
  const strength = new Float32Array(w * h), angle = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = lum[i - w + 1] + 2 * lum[i + 1] + lum[i + w + 1] - lum[i - w - 1] - 2 * lum[i - 1] - lum[i + w - 1];
    const gy = lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1] - lum[i - w - 1] - 2 * lum[i - w] - lum[i - w + 1];
    strength[i] = Math.hypot(gx, gy) / 4;
    // the line runs at right angles to the change in brightness; screen y points down
    angle[i] = (Math.atan2(-gy, gx) + Math.PI / 2 + 2 * Math.PI) % Math.PI;
  }
  return { strength, angle };
}

export interface Flow { x: number; y: number; dx: number; dy: number }

/** movement between two pictures, found block by block by looking for the best-matching shift */
export function motion(before: Float32Array, now: Float32Array, w: number, h: number, block = 12, reach = 5): Flow[] {
  const out: Flow[] = [];
  for (let by = reach; by + block + reach <= h; by += block) for (let bx = reach; bx + block + reach <= w; bx += block) {
    const cost = (dx: number, dy: number) => {
      let c = 0;
      for (let y = 0; y < block; y += 2) for (let x = 0; x < block; x += 2) c += Math.abs(now[(by + y) * w + bx + x] - before[(by + y - dy) * w + bx + x - dx]);
      return c;
    };
    const still = cost(0, 0);
    if (still < 0.9) continue; // nothing changed here
    let best = still, vx = 0, vy = 0;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const c = cost(dx, dy) + 0.02 * Math.hypot(dx, dy);
      if (c < best) { best = c; vx = dx; vy = dy; }
    }
    if ((vx || vy) && best < still * 0.6) out.push({ x: bx + block / 2, y: by + block / 2, dx: vx, dy: vy });
  }
  return out;
}

/**
 * Where a point of the visual field lands on V1.
 * x, y in -1…1 (right and up positive), 1 = edge of the field. Returns the hemisphere and a
 * target in scene centimetres. The layout is the textbook one: opposite side, upside down across
 * the calcarine sulcus, and the centre of gaze at the back with a logarithmic squeeze outwards.
 */
export function fieldToV1(x: number, y: number): { hemi: 'lh' | 'rh'; along: number; bank: number; at: [number, number, number] } {
  const ecc = Math.min(1, Math.hypot(x, y));
  const along = Math.log(1 + ecc * 60) / Math.log(61); // 0 = centre of gaze (back of the head), 1 = edge
  const bank = -(Math.atan2(y, Math.abs(x)) / (Math.PI / 2)); // -1 = below the groove (upper field), 1 = above it
  const hemi = x >= 0 ? 'lh' : 'rh';
  const back = -10.1 + along * 4.1, height = -0.25 + along * 0.95;
  return { hemi, along, bank, at: [(hemi === 'lh' ? 1 : -1) * 0.7, height + bank * 0.95, back] };
}

/** share of V1 devoted to the central part of the field, for the magnification bar */
export const v1Share = (ecc: number) => fieldToV1(ecc, 0).along;
