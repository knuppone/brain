import { existsSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPages, homeHtml, PAGES, SITE } from '../scripts/pages';
import { linkQuery, parseLink } from '../src/state/link';
import { tap } from '../src/ui/touch';

const files = buildPages();
const html = [...files].filter(([f]) => f.endsWith('.html'));

describe('learning pages', () => {
  it('have unique addresses, titles and descriptions of a sensible length', () => {
    for (const pick of [(p: (typeof PAGES)[0]) => p.slug, (p: (typeof PAGES)[0]) => p.title, (p: (typeof PAGES)[0]) => p.desc])
      expect(new Set(PAGES.map(pick)).size).toBe(PAGES.length);
    for (const p of PAGES) { expect(p.desc.length, p.slug).toBeGreaterThan(50); expect(p.desc.length, p.slug).toBeLessThanOrEqual(160); }
  });
  it('open a view that exists in the app', () => {
    for (const [file, text] of html) for (const [, q] of text.matchAll(/href="[./]*(\?[^"]+)"/g)) {
      const query = q.replace(/&amp;/g, '&');
      expect(linkQuery(parseLink(query)), `${file} ${query}`).toBe(query);
    }
  });
  it('have a picture and no broken internal links', () => {
    for (const p of PAGES) expect(existsSync(`public/shots/${p.slug}.jpg`), p.slug).toBe(true);
    for (const [file, text] of html) for (const [, href] of text.matchAll(/(?:href|src)="(\.[^"]*)"/g)) {
      const target = posix.join(posix.dirname(file), href.replace(/[?#].*$/, ''));
      const ok = target === './' || target === '.' || files.has(posix.join(target, 'index.html')) || existsSync(`public/${target}`);
      expect(ok, `${file} → ${href}`).toBe(true);
    }
  });
  it('are all in the sitemap', () => {
    for (const p of PAGES) expect(files.get('sitemap.xml')).toContain(`<loc>${SITE}learn/${p.slug}/</loc>`);
  });
  it('leave no gaps in the text', () => {
    for (const [file, text] of [...html, ['home', homeHtml('<!--head--><!--text-->')]]) expect(text, file).not.toMatch(/undefined|\[object|NaN/);
  });
});

describe('share links', () => {
  it('ignore anything unknown', () => {
    expect(parseLink('?level=head&select=skull')).toEqual({ level: 'brain', select: null, play: null });
    expect(parseLink('?level=cells&select=hippocampus').select).toBeNull();
    expect(parseLink('?play=nonsense').play).toBeNull();
    expect(parseLink('?level=cells').level).toBe('cells');
  });
});

it('says tap on touch screens only', () => {
  expect(tap('Click a lobe; double-click to go on', true)).toBe('Tap a lobe; double-tap to go on');
  expect(tap('Click', false)).toBe('Click');
});
