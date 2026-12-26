import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FUNCTIONS } from '../src/content/functions';
import { STRUCTURES, structureById } from '../src/content/regions';
import { search } from '../src/content/searchIndex';

describe('cortex by function', () => {
  it('lists the same areas in the same order as the model pipeline', () => {
    const list = /FUNCTIONAL = \[([^\]]*)\]/.exec(readFileSync('scripts/build_models.py', 'utf8'))![1];
    expect([...list.matchAll(/"(\w+)"/g)].map((m) => m[1])).toEqual(['none', ...FUNCTIONS.map((f) => f.id)]);
  });
  it('has unique ids and working links to other structures', () => {
    expect(new Set(STRUCTURES.map((s) => s.id)).size).toBe(STRUCTURES.length);
    for (const f of FUNCTIONS) for (const c of [...f.connects!, f.parent!]) expect(structureById.has(c), `${f.id} → ${c}`).toBe(true);
  });
  it.each([['motor cortex', 'm1'], ['M1', 'm1'], ['brodmann 4', 'm1'], ['V1', 'v1'], ['visual cortex', 'v1'], ['V2', 'v2'], ['V5', 'mt'], ['touch', 's1'], ['broca', 'broca'], ['face blindness', 'ffa'], ['hearing', 'auditory']])(
    'finds %s', (q, id) => { expect(search(q).slice(0, 3).map((r) => r.id)).toContain(id); });
});
