/**
 * Turns the app's own teaching texts into plain web pages at build time, so that people without
 * WebGL, search engines and assistants can read them. Each page links to the exact 3D view.
 */
import type { Plugin } from 'vite';
import { areasOf, DEEP, LOBES, structureById } from '../src/content/regions';
import { BORDERS_NOTE, FUNCTIONS } from '../src/content/functions';
import { BODY, BODY_NOTE } from '../src/content/bodymap';
import { CHEM_INFO, EFFECT_INFO, MIX_NOTE, MIXES } from '../src/content/chemistry';
import { CHEMS, EFFECTS, LINKS } from '../src/sim/chemistry';
import { SYSTEMS } from '../src/content/systems';
import { CELL_TYPES } from '../src/content/cells';
import { DRUGS, TRANSMITTERS } from '../src/content/synapse';
import { HONESTY_NOTE, KEY_IDEAS, PHASES, SIX_BEATS } from '../src/content/membrane';
import { SCENARIOS } from '../src/content/scenarios';

export const SITE = 'https://knuppone.github.io/brain/';
export const NAME = 'Brain to Synapse';
export const HOME_TITLE = 'Brain to Synapse: free interactive 3D brain';
export const HOME_DESC = 'Explore the human brain in 3D, free in your browser. Zoom from lobes and deep structures through dopamine pathways and neurons down to a firing action potential.';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slugify = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/['’]/g, '').replace(/\(.*?\)/g, '').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const p = (s: string) => `<p>${esc(s)}</p>`;
const ul = (xs: string[]) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
const h2 = (s: string) => `<h2>${esc(s)}</h2>`;
/** cut at a word, for the description search results show */
const clip = (s: string, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,;:.–—-]+\S*$/, '')}…`);
const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

export interface Page {
  slug: string;
  group: string;
  name: string;
  title: string;
  desc: string;
  lead: string;
  body: string;
  /** query that opens the matching view in the app */
  open: string;
  related: string[];
}

function collect(): Page[] {
  const pages: Page[] = [];
  const bySource = new Map<string, string>(); // "level:id" → slug
  const add = (keys: string[], page: Page) => { pages.push(page); keys.forEach((k) => bySource.set(k, page.slug)); };
  const link = (key: string) => key;

  for (const s of [...LOBES, ...DEEP]) {
    const plural = s.name.endsWith('ventricles');
    const the = `the ${low(s.name)}`;
    const areas = s.kind === 'lobe' ? areasOf(s.id) : [];
    add([`brain:${s.id}`, ...areas.map((a) => `brain:${a.id}`)], {
      slug: slugify(s.name), group: s.kind === 'lobe' ? 'Lobes of the cortex' : 'Deep structures and brainstem', name: s.name,
      title: `${s.name}: what ${plural ? 'they do' : 'it does'} and where ${plural ? 'they are' : 'it is'}`,
      desc: clip(`${s.tagline} ${s.does[0]} See ${the} in an interactive 3D brain.`),
      lead: s.tagline,
      body: h2(`What ${plural ? 'do' : 'does'} ${the} do?`) + ul(s.does)
        + h2(`What happens if ${the} ${plural ? 'are' : 'is'} damaged?`) + p(s.damage)
        + h2('Worth remembering') + p(s.fact)
        + (areas.length > 1 ? h2(`Areas of ${the}`) + areas.map((a) => `<section id="${a.id}"><h3>${esc(a.name)}</h3>${p(a.tagline)}${ul(a.does)}<p><b>If damaged:</b> ${esc(a.damage)}</p><p>${esc(a.fact)}</p><p><a href="../../?level=brain&amp;select=${a.id}">See ${esc(low(a.name))} in 3D</a></p></section>`).join('') : ''),
      open: `?level=brain&select=${s.id}`, related: (s.connects ?? []).map((c) => link(`brain:${c}`)),
    });
  }

  // ---- cortex by function: one page for each area people look up, small neighbours on the same page
  const F = (id: string) => FUNCTIONS.find((f) => f.id === id)!;
  const part = (id: string, level: 2 | 3 = 3) => { const f = F(id); return `<section id="${id}"><h${level}>${esc(f.name)}</h${level}>${p(f.tagline)}${ul(f.does)}<p><b>If damaged:</b> ${esc(f.damage)}</p>${p(f.fact)}<p><a href="../../?level=brain&amp;select=${id}">See it in 3D</a></p></section>`; };
  const TITLES: [string, string, string[]][] = [
    ['m1', 'Primary motor cortex (M1): what it does and its body map', ['premotor', 'sma']], ['s1', 'Primary somatosensory cortex (S1): touch and its body map', []],
    ['v1', 'V1, the primary visual cortex: what it does and how it maps your view', []], ['v2', 'V2 and V3: what the second and third visual areas do', ['v3']],
    ['v4', 'V4: the visual area for colour and shape', []], ['mt', 'MT / V5: the brain area that sees motion', []], ['auditory', 'Auditory cortex: where sound becomes hearing', []],
    ['broca', 'Broca’s area: speaking and grammar', []], ['wernicke', 'Wernicke’s area: understanding speech', []], ['pfc', 'Prefrontal cortex: planning, working memory and self-control', ['ofc']], ['ppc', 'Posterior parietal cortex: space, attention and reach', []],
  ];
  for (const [id, title, more] of TITLES) {
    const f = F(id);
    add([id, ...more].map((x) => `brain:${x}`), {
      slug: id === 'v2' ? 'v2-and-v3' : slugify(id === 'v1' ? 'v1 primary visual cortex' : id === 'v4' ? 'v4 colour' : id === 'mt' ? 'mt v5 motion' : f.name), group: 'Cortex by function', name: id === 'v2' ? 'V2 and V3' : f.name, title,
      desc: clip(`${f.tagline} ${f.does[0]} See it on an interactive 3D brain.`), lead: f.tagline,
      body: h2('What does it do?') + ul(f.does) + h2('What happens if it is damaged?') + p(f.damage) + h2('Worth remembering') + p(f.fact) + more.map((x) => part(x, 2)).join('') + `<p class="note">${esc(BORDERS_NOTE)}</p>`,
      open: `?level=brain&select=${id}`, related: [...(['v1', 'v2', 'v4', 'mt'].includes(id) ? ['play:see'] : ['m1', 's1'].includes(id) ? ['play:body'] : []), ...(f.connects ?? []).map((c) => link(`brain:${c}`))],
    });
  }
  add(['play:see', 'brain:lo', 'brain:ffa'], {
    slug: 'how-vision-works', group: 'Cortex by function', name: 'How vision works', title: 'How the brain sees: from the eye through V1, V2, V4 and MT',
    desc: 'Follow a picture through the visual system: edges in V1, contours in V2, colour in V4, motion in MT, then faces and objects. With an interactive lab.',
    lead: 'You see with the back of your head. A picture is taken apart into edges, colours and movement, and put together again as things you know.',
    body: h2('Step by step through the visual areas') + `<ol><li><b>Eye.</b> Only the centre of your gaze is sharp. Your eyes jump several times a second to fill in the rest.</li><li><b>Thalamus.</b> Cells compare each spot with its surroundings, so changes in brightness get through and even areas go quiet.</li>${['v1', 'v2', 'v3', 'v4', 'mt'].map((x) => `<li><b>${esc(F(x).name)}.</b> ${esc(F(x).tagline)} ${esc(F(x).does[0])}</li>`).join('')}<li><b>Object and face areas.</b> ${esc(F('lo').tagline)} ${esc(F('ffa').tagline)}</li></ol>`
      + h2('Why is the image flipped in the brain?') + p('The right half of your view lands on the left side of the brain and the other way round. Above and below are swapped too: the upper part of the view lands below the calcarine groove. Nothing needs turning back, because no one inside is looking at the picture. What matters is which cells are active.')
      + h2('Two streams: where and what') + p('From V1 the signal spreads along two broad routes. One runs up through V3 and MT to the parietal lobe and deals with where things are and how to reach them. The other runs down through V4 to the object and face areas and deals with what they are. The two share information all the time.')
      + h2('What happens when one area is damaged?') + ul(['V1 on one side: the opposite half of the view goes blind in both eyes.', 'V4 on both sides: colour fades to grey.', 'MT on both sides, very rarely: movement turns into still pictures.', 'Face area: people are recognised by voice or clothes, not by face.']) + part('lo') + part('ffa') + `<p class="note">${esc(BORDERS_NOTE)}</p>`,
    open: '?play=see', related: ['brain:v1', 'brain:v2', 'brain:v4', 'brain:mt', 'systems:vision', 'brain:occipital'],
  });
  add(['play:body'], {
    slug: 'motor-homunculus-body-map', group: 'Cortex by function', name: 'Body map (homunculus)', title: 'The homunculus: your body mapped on the motor and touch cortex',
    desc: 'Why hands and lips take up so much of the brain. Touch a body part and see its patch on the motor and somatosensory cortex in 3D.',
    lead: 'Two strips across the top of the brain hold a map of your body: one moves it, the other feels it.',
    body: h2('How is the body laid out?') + `<ol>${BODY.map((b) => `<li><b>${esc(b.name)}.</b> ${esc(b.note)}</li>`).join('')}</ol>` + h2('Why are the hands and lips so large?') + p('Space goes to precision, not to size. Fingers, lips and tongue need fine control and have very sensitive skin, so they get large patches. The back is big but gets little.')
      + h2('Why is it on the opposite side?') + p('Most motor fibres cross to the other side low in the medulla, and touch signals cross on their way up. So the left half of the brain moves and feels the right half of the body.') + `<p class="note">${esc(BODY_NOTE)}</p>`,
    open: '?play=body', related: ['brain:m1', 'brain:s1', 'systems:movement', 'systems:touch', 'play:wiggle'],
  });
  add(['play:mix'], {
    slug: 'how-neurotransmitters-interact', group: 'Brain chemistry', name: 'How neurotransmitters interact', title: 'What happens if dopamine goes up? How neurotransmitters affect each other',
    desc: 'Raise or lower dopamine, serotonin, GABA and others and see the knock-on effects on focus, calm, movement and learning in an interactive model.',
    lead: 'No brain chemical works alone. Change one and the others push back.',
    body: h2('What happens if you raise or lower each one?') + CHEMS.map((c) => `<h3>${CHEM_INFO[c].name}</h3><p><b>More:</b> ${esc(CHEM_INFO[c].more)}</p><p><b>Less:</b> ${esc(CHEM_INFO[c].less)}</p>`).join('')
      + h2('How do they influence each other?') + `<ul>${LINKS.map((l) => `<li><b>${CHEM_INFO[l.from].name} ${l.w > 0 ? 'raises' : 'lowers'} ${low(CHEM_INFO[l.to].name === 'GABA' ? 'GABA' : CHEM_INFO[l.to].name)}.</b> ${esc(l.why)}</li>`).join('')}</ul>`
      + h2('Everyday and medical examples') + MIXES.slice(1).map((m) => `<h3>${esc(m.name)}</h3>${p(m.note)}`).join('') + h2('What the model shows') + p(`It follows seven chemicals and estimates ${EFFECTS.map((e) => low(EFFECT_INFO[e].name)).join(', ')}.`) + `<p class="note">${esc(MIX_NOTE)}</p>`,
    open: '?play=mix', related: ['systems:dopamine', 'systems:serotonin', 'systems:noradrenaline', 'systems:acetylcholine', 'synapse:gaba', 'synapse:glutamate', 'systems:histamine'],
  });

  const drugNotes = (id: string) => {
    const ds = DRUGS.filter((d) => (d.transmitters as string[]).includes(id));
    return ds.length ? h2('Medicines, drugs and toxins that act here') + ds.map((d) => `<h3>${esc(d.name)}</h3>${p(`${d.target}. ${d.mechanism}`)}${p(d.note)}`).join('') : '';
  };
  for (const s of SYSTEMS) {
    if (s.id === 'fast') continue; // covered by the glutamate and GABA pages
    const t = TRANSMITTERS.find((x) => x.id === s.id);
    const chemical = s.kind === 'chemical';
    add([`systems:${s.id}`, ...(t ? [`synapse:${t.id}`] : [])], {
      slug: slugify(chemical ? `${s.name} in the brain` : `${s.name} pathway`), group: chemical ? 'Brain chemistry' : 'Pathways', name: chemical ? s.name : `${s.name} pathway`,
      title: chemical ? `${s.name} in the brain: what it does and where it goes` : `${s.name}: the pathway through the brain, step by step`,
      desc: clip(`${s.tagline} ${s.lede}`), lead: s.lede,
      body: h2(chemical ? `What does ${low(s.name)} do?` : 'What does this pathway do?') + ul(s.does)
        + (s.routes?.length ? h2('Where it starts and where it goes') + s.routes.map((r) => `<h3>${esc(r.name)}</h3><p>${esc(r.from)} → ${esc(r.to)}. ${esc(r.role)}</p>`).join('') : '')
        + (s.steps?.length ? h2('The route, step by step') + `<ol>${s.steps.map((x) => `<li><b>${esc(x.title)}.</b> ${esc(x.explain)}</li>`).join('')}</ol>` : '')
        + (t ? h2('At the synapse') + ul(t.bullets) + p(`${t.effect} ${t.clearance}`) + drugNotes(t.id) : '')
        + h2('In the clinic') + p(s.clinical) + h2('Worth remembering') + p(s.fact) + (t && t.fact !== s.fact ? p(t.fact) : '')
        + (s.simplified ? `<p class="note">${esc(s.simplified)}</p>` : ''),
      open: `?level=systems&select=${s.id}`, related: s.lit.map((c) => link(`brain:${c}`)),
    });
  }
  for (const t of TRANSMITTERS) {
    if (bySource.has(`synapse:${t.id}`)) continue;
    add([`synapse:${t.id}`], {
      slug: slugify(t.name), group: 'Brain chemistry', name: t.name, title: `${t.name}: how it works at the synapse`,
      desc: clip(`${t.tagline} ${t.bullets[0]}`), lead: t.tagline,
      body: h2(`What does ${/^[A-Z]{2}/.test(t.name) ? t.name : low(t.name)} do?`) + ul(t.bullets) + h2('What happens at the receiving side') + p(`${t.receptors} ${t.effect}`)
        + h2('How it is cleared away') + p(t.clearance) + drugNotes(t.id) + h2('In the clinic') + p(t.clinical) + h2('Worth remembering') + p(t.fact) + `<p class="note">${esc(t.simplified)}</p>`,
      open: `?level=synapse&select=${t.id}`, related: [link('membrane:ap'), ...TRANSMITTERS.filter((x) => x !== t).map((x) => link(`synapse:${x.id}`))],
    });
  }
  for (const c of CELL_TYPES) {
    add([`cells:${c.id}`], {
      slug: slugify(c.name), group: 'Brain cells', name: c.name, title: `${c.name}: shape, job and location`,
      desc: clip(`${c.tagline} ${c.does[0]}`), lead: c.tagline,
      body: h2('What does it do?') + ul(c.does) + h2('Where is it found?') + p(c.where)
        + (c.transmitter ? h2('Its chemical signal') + p(`${c.transmitter.name} (${c.transmitter.effect}): ${c.transmitter.note}.`) : '')
        + h2('Size and numbers') + p(c.numbers) + (c.labels.length ? h2('Its parts') + ul(c.labels.map((l) => `${l.title}: ${l.note}`)) : '')
        + (c.clinical ? h2('In the clinic') + p(c.clinical) : '') + h2('Worth remembering') + p(c.fact) + (c.simplified ? `<p class="note">${esc(c.simplified)}</p>` : ''),
      open: `?level=cells&select=${c.id}`, related: CELL_TYPES.filter((x) => x !== c && x.group === c.group).map((x) => link(`cells:${x.id}`)).concat(link('membrane:ap')),
    });
  }
  add(['membrane:ap'], {
    slug: 'action-potential', group: 'How neurons signal', name: 'Action potential', title: 'Action potential explained, with a live simulation',
    desc: 'How a neuron fires, in six steps: sodium in, potassium out, and why the spike never runs backwards. With an interactive simulation you can stimulate and block.',
    lead: 'A nerve signal is a brief flip of the voltage across a cell membrane, about 100 millivolts tall and over in a few thousandths of a second.',
    body: h2('The six phases of an action potential') + `<ol>${SIX_BEATS.map((b) => `<li><b>${esc(PHASES[b].name)}.</b> ${esc(PHASES[b].why)}</li>`).join('')}</ol>`
      + h2('The ideas behind it') + KEY_IDEAS.map((k) => `<h3>${esc(k.title.replace(/\.$/, ''))}</h3>${p(k.text)}`).join('') + `<p class="note">${esc(HONESTY_NOTE)}</p>`,
    open: '?level=membrane', related: ['synapse:glutamate', 'cells:pyramidal', 'cells:oligodendrocyte'],
  });
  for (const s of SCENARIOS) {
    add([`play:${s.id}`], {
      slug: slugify(`what happens in your brain ${s.name}`), group: 'Your brain in action', name: s.name,
      title: `${s.name}: what happens in your brain`, desc: clip(`${s.line}. ${s.steps.map((x) => x.title).join(', ')}: watch the brain regions light up in 3D.`), lead: `${s.line}.`,
      body: h2('Step by step') + `<ol>${s.steps.map((x) => `<li><b>${esc(x.title)}.</b> ${esc(x.text)} <span class="in">${x.regions.map((r) => esc(structureById.get(r)!.name)).join(', ')}</span></li>`).join('')}</ol><p class="note">Simplified: in a real brain these steps overlap and feed back on each other.</p>`,
      open: `?play=${s.id}`, related: [...new Set([...(s.pathway ? [`systems:${s.pathway}`] : []), ...s.steps.flatMap((x) => x.regions.map((r) => `brain:${r}`))])],
    });
  }
  for (const q of pages) q.related = [...new Set(q.related.map((k) => bySource.get(k)).filter((x): x is string => !!x && x !== q.slug))].slice(0, 8);
  return pages;
}

export const PAGES = collect();
const GROUPS = [...new Set(PAGES.map((x) => x.group))];

const CSS = `:root{--bg:#f4f5f8;--card:#fff;--fg:#171b26;--dim:#535c70;--line:#dce0e8;--acc:#a85404;--btn:#a85404;--btnfg:#fff}
@media(prefers-color-scheme:dark){:root{--bg:#0c0e13;--card:#171a21;--fg:#e9ecf3;--dim:#a2abbd;--line:#2a2f3a;--acc:#ffb86b;--btn:#ffb86b;--btnfg:#1b1206;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.62 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:760px;margin:0 auto;padding:0 20px}header{display:flex;gap:18px;align-items:center;padding-top:18px;font-size:15px}header b{margin-right:auto}
a{color:var(--acc)}header a{text-decoration:none;color:var(--fg)}h1{font-size:clamp(30px,6vw,42px);line-height:1.12;margin:30px 0 10px;letter-spacing:-.02em;text-wrap:balance}
h2{font-size:23px;margin:36px 0 8px;line-height:1.25}h3{font-size:18px;margin:22px 0 4px}p,ul,ol{margin:8px 0}li{margin:6px 0}.lead{font-size:20px;color:var(--dim);text-wrap:pretty}
.hero{display:block;position:relative;margin:22px 0 8px;border-radius:18px;overflow:hidden;background:#171a21}.hero img{display:block;width:100%;height:auto}
.btn{display:inline-block;background:var(--btn);color:var(--btnfg);font-weight:650;text-decoration:none;padding:12px 20px;border-radius:12px;margin:8px 0}
.note,.in{color:var(--dim);font-size:15px}.in{display:block}.chips{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none}.chips a{display:block;border:1px solid var(--line);background:var(--card);border-radius:999px;padding:6px 14px;text-decoration:none;color:var(--fg);font-size:15px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;padding:0;list-style:none}.grid li{margin:0}.grid a{display:block;height:100%;border:1px solid var(--line);background:var(--card);border-radius:14px;overflow:hidden;text-decoration:none;color:var(--fg);font-size:15.5px;font-weight:620}.grid img{display:block;width:100%;height:auto}.grid span{display:block;padding:9px 13px 12px}
section{border-top:1px solid var(--line);margin-top:18px}footer{margin-top:52px;padding-top:18px;padding-bottom:40px;border-top:1px solid var(--line);color:var(--dim);font-size:15px}`;

function shell(o: { path: string; title: string; desc: string; image: string; ld: object[]; main: string; up: string }): string {
  const url = SITE + o.path;
  const title = `${o.title} | ${NAME}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(o.desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:site_name" content="${NAME}"><meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}shots/${o.image}.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${o.up}icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${o.up}icon-180.png"><style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': o.ld }).replace(/</g, '\\u003c')}</script></head><body>
<header><b><a href="${o.up}">${NAME}</a></b><a href="${o.up}learn/">All topics</a><a href="${o.up}teachers/">For teachers</a></header><main>${o.main}</main>
<footer><p>${NAME} is a free teaching tool. It is not a medical reference. The texts have not yet been reviewed by a neuroscientist; if you spot a mistake, <a href="https://github.com/knuppone/brain/issues">please report it</a>.</p>
<p>Further reading: Kandel et al., <i>Principles of Neural Science</i>; Purves et al., <i>Neuroscience</i>. <a href="https://github.com/knuppone/brain/blob/HEAD/ATTRIBUTION.md">Where the 3D models come from</a>.</p></footer></body></html>`;
}

const crumbs = (path: string, name: string) => ({ '@type': 'BreadcrumbList', itemListElement: [
  { '@type': 'ListItem', position: 1, name: NAME, item: SITE }, { '@type': 'ListItem', position: 2, name: 'All topics', item: `${SITE}learn/` }, { '@type': 'ListItem', position: 3, name, item: SITE + path },
] });

const TEACHERS = `<h1>Using ${NAME} in class</h1><p class="lead">Free, nothing to install, no accounts, no tracking. It runs in the browser on computers, tablets and phones.</p>
<a class="btn" href="../">Open the 3D brain</a>
<h2>Five ready-made activities</h2>
<h3>Build a sentence, one region at a time (15 minutes)</h3><p>Play <a href="../?play=read">Read a word aloud</a>. Pause at every step and let students predict which part comes next and why. Then ask what would change if one region were damaged, and check with the page for that lobe.</p>
<h3>All or nothing (20 minutes)</h3><p>Open the <a href="../?level=membrane">action potential lab</a>. Students find the weakest stimulus that still gives a spike, then double it and compare the height of the two spikes. Next they block the sodium channels with TTX and explain what they see.</p>
<h3>Who holds the brake? (15 minutes)</h3><p>On the <a href="../?level=cells">Cells level</a>, stimulate the circuit, then switch inhibition off and stimulate again. Students describe the difference and connect it to seizures.</p>
<h3>Cause and effect in brain chemistry (20 minutes)</h3><p>Open the <a href="../?play=mix">chemistry mixer</a>. Students predict what happens to movement when dopamine drops, test it, and read the explanation. Then they try alcohol, let weeks pass, go back to an ordinary day, and explain why the brain is now overexcited.</p>
<h3>See like V1 (15 minutes)</h3><p>In <a href="../?play=see">How you see</a>, students move a dot across the field of view and find the rule for where it lands. Then they predict what a person with damage to left V1 would miss.</p>
<h2>Link straight to what you are teaching</h2><p>Go to any view and press Share, or copy the address. The link opens the same structure, cell or scenario for every student. Examples: <a href="../?level=brain&amp;select=hippocampus">hippocampus</a>, <a href="../?level=systems&amp;select=dopamine">dopamine pathways</a>, <a href="../?level=synapse&amp;select=gaba">GABA at the synapse</a>.</p>
<h2>What is real and what is simplified</h2><ul><li>Lobes, areas, main grooves and most deep structures come from published brain data averaged over many people.</li><li>The small folds, the cerebellum and the brainstem are modelled, not scanned.</li><li>Pathways are smooth sketches of real routes. Cells, synapses and channels are drawn from textbook anatomy, with sizes changed where that helps.</li><li>The action potential runs on the Hodgkin–Huxley equations with their original squid axon values, so timing differs from human neurons.</li></ul>
<h2>Before you rely on it</h2><p>The texts have not yet been reviewed by a neuroscientist. Please check anything you will test students on, and <a href="https://github.com/knuppone/brain/issues">tell us</a> about mistakes. It needs a browser with WebGL, which nearly all from recent years have. On older school computers, try it before the lesson; every topic also has a <a href="../learn/">plain page</a>.</p>`;

/** every generated file: path → contents */
export function buildPages(): Map<string, string> {
  const out = new Map<string, string>();
  const name = new Map(PAGES.map((x) => [x.slug, x.name]));
  for (const q of PAGES) {
    const path = `learn/${q.slug}/`;
    out.set(`${path}index.html`, shell({
      path, title: q.title, desc: q.desc, image: q.slug, up: '../../',
      ld: [{ '@type': 'LearningResource', name: q.title, description: q.desc, url: SITE + path, image: `${SITE}shots/${q.slug}.jpg`, learningResourceType: 'Interactive 3D explanation', isAccessibleForFree: true, inLanguage: 'en', about: q.name, isPartOf: { '@type': 'WebSite', name: NAME, url: SITE } }, crumbs(path, q.name)],
      main: `<h1>${esc(q.name)}</h1><p class="lead">${esc(q.lead)}</p><a class="hero" href="../../${esc(q.open)}"><img src="../../shots/${q.slug}.jpg" width="1200" height="630" alt="${esc(`${q.name}, shown in the 3D model`)}"></a><a class="btn" href="../../${esc(q.open)}">Open in 3D</a>${q.body}`
        + (q.related.length ? `<h2>Related</h2><ul class="chips">${q.related.map((r) => `<li><a href="../${r}/">${esc(name.get(r)!)}</a></li>`).join('')}</ul>` : ''),
    }));
  }
  const index = GROUPS.map((g) => h2(g) + `<ul class="grid">${PAGES.filter((x) => x.group === g).map((x) => `<li><a href="${x.slug}/"><img src="../shots/${x.slug}.jpg" width="1200" height="630" alt="" loading="lazy"><span>${esc(x.name)}</span></a></li>`).join('')}</ul>`).join('');
  out.set('learn/index.html', shell({ path: 'learn/', title: 'Brain parts, chemistry and cells explained', desc: 'Short, plain explanations of the parts of the brain, its chemistry, its cells and how they signal. Each one opens in an interactive 3D model.', image: 'home', up: '../',
    ld: [{ '@type': 'CollectionPage', name: 'All topics', url: `${SITE}learn/` }], main: `<h1>The brain, topic by topic</h1><p class="lead">Short explanations of each part. Every page opens the matching 3D view.</p><a class="btn" href="../">Open the 3D brain</a>${index}` }));
  out.set('teachers/index.html', shell({ path: 'teachers/', title: 'Free 3D brain for the classroom', desc: 'Teach the brain with a free 3D model: five ready-made activities, links straight to any structure, and a clear list of what is simplified. No accounts, no install.', image: 'home', up: '../',
    ld: [{ '@type': 'WebPage', name: 'For teachers', url: `${SITE}teachers/`, audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' } }], main: TEACHERS }));
  const urls = ['', 'learn/', 'teachers/', ...PAGES.map((x) => `learn/${x.slug}/`)];
  out.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  return out;
}

/** tags and readable text for the front page; React replaces the text once the app is ready */
export function homeHtml(html: string): string {
  const ld = { '@context': 'https://schema.org', '@type': 'WebApplication', name: NAME, url: SITE, description: HOME_DESC, applicationCategory: 'EducationalApplication', operatingSystem: 'Any (web browser)', browserRequirements: 'Requires WebGL 2', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }, image: `${SITE}shots/home.jpg`, inLanguage: 'en', audience: { '@type': 'EducationalAudience', educationalRole: 'student' } };
  const head = `<title>${HOME_TITLE}</title><meta name="description" content="${esc(HOME_DESC)}" /><link rel="canonical" href="${SITE}" />
    <meta property="og:type" content="website" /><meta property="og:site_name" content="${NAME}" /><meta property="og:title" content="${HOME_TITLE}" /><meta property="og:description" content="${esc(HOME_DESC)}" /><meta property="og:url" content="${SITE}" /><meta property="og:image" content="${SITE}shots/home.jpg" /><meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" /><meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const text = `<div class="splash"><h1>${NAME}</h1><p>${esc(HOME_DESC)}</p><p><a href="./learn/">Read about every part of the brain</a> · <a href="./teachers/">For teachers</a></p>${GROUPS.map((g) => `<h2>${g}</h2><p>${PAGES.filter((x) => x.group === g).map((x) => `<a href="./learn/${x.slug}/">${esc(x.name)}</a>`).join(', ')}</p>`).join('')}</div>`;
  return html.replace('<!--head-->', head).replace('<!--text-->', text);
}

export function pages(): Plugin {
  return {
    name: 'learning-pages',
    transformIndexHtml: { order: 'pre', handler: homeHtml },
    generateBundle() { for (const [fileName, source] of buildPages()) this.emitFile({ type: 'asset', fileName, source }); },
  };
}
