import { describe, expect, it } from 'vitest';
import { BODY } from '../src/content/bodymap';
import { edges, fieldToV1, luminance, motion, v1Share } from '../src/sim/vision';

const W = 60, H = 48;
const picture = (f: (x: number, y: number) => number) => Float32Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)));
const strongest = (lum: Float32Array) => { const e = edges(lum, W, H); let b = 0; e.strength.forEach((s, i) => { if (s > e.strength[b]) b = i; }); return e.angle[b]; };

describe('vision lab', () => {
  it('tells upright, flat and slanted edges apart', () => {
    expect(strongest(picture((x) => +(x > 30)))).toBeCloseTo(Math.PI / 2, 2);
    expect(Math.sin(strongest(picture((_, y) => +(y > 24))))).toBeCloseTo(0, 2);
    // brighter below a line that climbs to the right
    expect(strongest(picture((x, y) => +(x + y > 50)))).toBeCloseTo(Math.PI / 4, 1);
  });
  it('is quiet on an even surface', () => expect(Math.max(...edges(picture(() => 0.5), W, H).strength)).toBe(0));
  it('sees which way things move, and nothing in a still picture', () => {
    const ball = (cx: number, cy: number) => picture((x, y) => (Math.hypot(x - cx, y - cy) < 9 ? 0.6 + 0.4 * Math.sin((x - cx) * 0.9) * Math.cos((y - cy) * 1.1) : 0));
    const f = motion(ball(28, 24), ball(31, 22), W, H);
    expect(f.length).toBeGreaterThan(0);
    const mean = (k: 'dx' | 'dy') => f.reduce((a, v) => a + v[k], 0) / f.length;
    expect(mean('dx')).toBeGreaterThan(2); expect(mean('dy')).toBeLessThan(-1.2);
    expect(motion(ball(28, 24), ball(28, 24), W, H)).toEqual([]);
  });
  it('sends each half of the view to the opposite side, upside down', () => {
    expect(fieldToV1(0.5, 0).hemi).toBe('lh'); expect(fieldToV1(-0.5, 0).hemi).toBe('rh');
    expect(fieldToV1(0.3, 0.4).at[1]).toBeLessThan(fieldToV1(0.3, -0.4).at[1]);
    expect(fieldToV1(0.02, 0).at[2]).toBeLessThan(fieldToV1(0.9, 0).at[2]);
  });
  it('gives the centre of gaze far more room than the edge', () => expect(v1Share(0.1)).toBeGreaterThan(0.4));
  it('converts colour to brightness', () => expect(luminance(new Uint8ClampedArray([255, 255, 255, 255]), new Float32Array(1))[0]).toBeCloseTo(1));
});

it('hand, lips and tongue get the largest patches, and the map runs from foot to tongue', () => {
  const top = [...BODY].sort((a, b) => b.share - a.share).slice(0, 3).map((b) => b.id).sort();
  expect(top).toEqual(['hand', 'lips', 'tongue']);
  for (let i = 1; i < BODY.length; i++) expect(Math.abs(BODY[i].m1[0])).toBeGreaterThan(Math.abs(BODY[i - 1].m1[0]));
});
