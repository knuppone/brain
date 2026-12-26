// Pictures for the learning pages, taken from the app itself.
// Usage: npm run build && npx vite preview --port 5190, then: node scripts/shots.mjs [part] [parts] [only-slug]
// Needs Playwright with Chromium.
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [part = '0', parts = '1', only] = process.argv.slice(2);
mkdirSync('public/shots', { recursive: true });
const jobs = [['home', ''], ...readdirSync('dist/learn', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) =>
  [d.name, /class="hero" href="\.\.\/\.\.\/([^"]*)"/.exec(readFileSync(`dist/learn/${d.name}/index.html`, 'utf8'))[1].replace(/&amp;/g, '&')])]
  .filter((_, i) => i % +parts === +part).filter(([s]) => !only || s === only);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'dark' });
// views that frame themselves around the interface: shoot large, keep the part that matters
const CLIP = { 'action-potential': [50, 95, 1180, 620], 'pyramidal-neuron': [0, 30, 1360, 714], 'cerebellar-granule-cell': [60, 60, 1240, 651] };
for (const [slug, query] of jobs) {
  const clip = CLIP[slug];
  await page.setViewportSize(clip ? { width: 1440, height: 900 } : { width: 1200, height: 630 });
  await page.goto(`http://127.0.0.1:5190/${query}`);
  await page.waitForFunction(() => window.__brain && !window.__brain.core.getState().loading, null, { timeout: 40000 });
  await page.evaluate(() => window.__brain.core.getState().set({ panelOpen: false, hover: null }));
  await page.addStyleTag({ content: '.topbar,.rail,.panel,.panel-toggle,.dock,.left-col,.viewer,.scalebar,.player,.mem-banner,.lab,.loading{visibility:hidden!important}.loading{display:none!important}' });
  if (query.includes('play=')) await page.evaluate(() => { const b = window.__brain.brain; const s = b.getState().scenario; if (!s) return; b.getState().set({ scenario: { ...s, step: s.id === 'read' || s.id === 'wiggle' ? 3 : 1, playing: false } }); });
  await page.waitForTimeout(3600);
  await page.evaluate((home) => {
    const cam = window.__brain.manager.camera;
    if (window.__brain.manager.current.manualFraming) return;
    if (home) cam.setViewOffset(1200, 630, -250, 0, 1200, 630); else cam.clearViewOffset();
    cam.fov = 25; cam.updateProjectionMatrix();
    if (home) {
      document.querySelector('.callouts').style.display = 'none';
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:64px;top:195px;width:480px;z-index:99;color:#fff;font-family:system-ui,sans-serif';
      d.innerHTML = '<div style="font-size:66px;font-weight:750;line-height:1.04;letter-spacing:-.02em">Brain to Synapse</div><div style="font-size:29px;line-height:1.35;color:#c4cbd9;margin-top:18px">A free 3D brain you can explore, down to a single spike</div>';
      document.body.append(d);
    }
  }, slug === 'home');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `public/shots/${slug}.jpg`, type: 'jpeg', quality: 80, ...(clip && { clip: { x: clip[0], y: clip[1], width: clip[2], height: clip[3] } }) });
}
if (part === '0' && !only) {
  const svg = readFileSync('public/icon.svg', 'utf8').replace('rx="11"', 'rx="0"');
  for (const n of [180, 192, 512]) {
    await page.setViewportSize({ width: n, height: n });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
    await page.screenshot({ path: `public/icon-${n}.png` });
  }
}
await browser.close();
