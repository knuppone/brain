import { useEffect, useState } from 'react';
import { band, CHEM_INFO, EFFECT_INFO, MIX_NOTE, MIXES } from '../content/chemistry';
import { CHEMS, effect, EFFECTS, LINKS, reasons, signal, type Chem, type Effect } from '../sim/chemistry';
import { useMixer } from '../state/mixState';
import { useCore } from '../state/store';
import { useSystems } from '../state/systemsState';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const phone = () => window.innerWidth <= 860;

export function openMixer() {
  useCore.getState().select('systems', null);
  useCore.getState().set({ panelOpen: !phone() });
  useSystems.getState().set({ mode: 'chemical', step: 0, playing: false, mixer: true });
}
const closeMixer = () => useSystems.getState().set({ mixer: false });

/** the sliders: what you change (thumb) and where the level ends up (coloured bar) */
function Controls() {
  const { supply, level, sens, mix, focus, setSupply, useMix: choose, weeks, reset, look } = useMixer();
  const adapted = CHEMS.some((c) => Math.abs(sens[c] - 1) > 0.02);
  const m = MIXES.find((x) => x.id === mix);
  return (
    <>
      <div className="stages mixes" role="group" aria-label="Situations">
        {MIXES.map((x) => <button key={x.id} className={x.id === mix ? 'on' : ''} onClick={() => choose(x.id)}>{x.name}</button>)}
      </div>
      <small className="tagline mix-cap">{phone() ? '▲ is the level after the others push back' : 'Drag to set the supply. ▲ shows where the level ends up once the others push back.'}</small>
      <div className="mix-sliders">
        {CHEMS.map((c) => {
          const i = CHEM_INFO[c], gap = level[c] - supply[c], pushed = Math.abs(gap) >= 0.03;
          return (
            <div key={c} className={`mix-row ${focus === c ? 'on' : ''}`} style={{ ['--c' as string]: i.color }}>
              <button className="mix-name" onClick={() => look(c)}>{i.name}</button>
              <div className="mix-track">
                <i className="fill" style={{ width: `${supply[c] * 50}%` }} /><i className="mid" />
                {pushed && <i className="ends" style={{ left: `${Math.min(100, level[c] * 50)}%` }} />}
                <input type="range" min="0" max="2" step="0.05" value={supply[c]} aria-label={`${i.name} supply`} aria-valuetext={`set to ${pct(supply[c])}, level ${pct(level[c])}`}
                  onChange={(e) => setSupply(c, +e.target.value)} onPointerDown={() => look(c)} />
              </div>
              <span className="mix-val">{pct(level[c])}<i>{pushed ? (gap > 0 ? '↑' : '↓') : ''}</i></span>
            </div>
          );
        })}
      </div>
      <p className="mix-note">{m && m.id === 'day' && adapted ? 'The supply is back to normal, but the receivers are not. That mismatch is what withdrawal or a rebound is. Look at what changed.' : m ? m.note : phone() ? (supply[focus] >= 1 ? CHEM_INFO[focus].more : CHEM_INFO[focus].less) : 'Your own mix. The panel on the right shows what follows from it.'}</p>
      <div className="player-foot">
        <button className="btn primary" onClick={weeks}>Let weeks pass</button>
        <button className="btn" onClick={reset}>Reset</button>
      </div>
      {adapted && (
        <p className="mix-adapt"><b>Receivers have adapted.</b> {[...CHEMS].sort((a, b) => Math.abs(sens[b] - 1) - Math.abs(sens[a] - 1)).filter((c) => Math.abs(sens[c] - 1) > 0.05).slice(0, 3).map((c) => `${CHEM_INFO[c].name} ${sens[c] < 1 ? 'less' : 'more'} sensitive (${pct(sens[c])})`).join(', ')}.{mix === 'day' ? '' : ' Go back to an ordinary day to see what stopping suddenly does.'}</p>
      )}
    </>
  );
}

/** who pushes on whom: green arrows raise, red ones hold back */
function Network() {
  const { level, sens, focus, look } = useMixer();
  const s = signal(level, sens);
  const at = Object.fromEntries(CHEMS.map((c, i) => { const a = -Math.PI / 2 + (i / CHEMS.length) * 2 * Math.PI; return [c, [150 + 105 * Math.cos(a), 132 + 100 * Math.sin(a)]]; })) as Record<Chem, [number, number]>;
  const mine = LINKS.filter((l) => l.from === focus || l.to === focus);
  return (
    <>
      <svg className="net" viewBox="0 0 300 264" role="group" aria-label="How the chemicals influence each other">
        <defs>{(['up', 'down'] as const).map((k) => <marker key={k} id={`tip-${k}`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto"><path className={k} d={k === 'up' ? 'M0 0L8 4L0 8z' : 'M5 0h3v8h-3z'} /></marker>)}</defs>
        {LINKS.map((l) => {
          const [x1, y1] = at[l.from], [x2, y2] = at[l.to], d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
          const r = 27, bend = 13, mx = (x1 + x2) / 2 - uy * bend, my = (y1 + y2) / 2 + ux * bend;
          const on = l.from === focus || l.to === focus, push = Math.abs(l.w * (s[l.from] - 1));
          return <path key={l.from + l.to} className={`link ${l.w > 0 ? 'up' : 'down'} ${on ? 'on' : ''} ${push > 0.02 ? 'live' : ''}`} markerEnd={`url(#tip-${l.w > 0 ? 'up' : 'down'})`}
            d={`M${x1 + ux * r} ${y1 + uy * r}Q${mx} ${my} ${x2 - ux * r} ${y2 - uy * r}`} strokeWidth={1.1 + Math.min(4, push * 22)} style={{ animationDuration: `${Math.max(0.5, 1.6 / Math.max(0.3, s[l.from]))}s` }} />;
        })}
        {CHEMS.map((c) => {
          const [x, y] = at[c], i = CHEM_INFO[c], r = 9 + 11 * Math.sqrt(Math.min(2.2, level[c]));
          return (
            <g key={c} className={`node ${c === focus ? 'on' : ''}`} role="button" tabIndex={0} aria-label={`${i.name}, ${pct(level[c])}`} onClick={() => look(c)} onKeyDown={(e) => e.key === 'Enter' && look(c)} style={{ ['--c' as string]: i.color }}>
              <circle cx={x} cy={y} r="25" className="hit" /><circle cx={x} cy={y} r={r} className="disc" /><text x={x} y={y + 4}>{i.short}</text>
            </g>
          );
        })}
      </svg>
      <p className="key2"><i className="up" /> raises <i className="down" /> holds back <span>Thicker and moving = pushing right now</span></p>
      <h3>{CHEM_INFO[focus].name}: what it is linked to</h3>
      <ul className="mix-why">{mine.map((l) => <li key={l.from + l.to} className={l.w > 0 ? 'up' : 'down'}><b>{CHEM_INFO[l.from].name} → {CHEM_INFO[l.to].name}</b> {l.why}</li>)}</ul>
    </>
  );
}

function Effects() {
  const { level, sens, supply, focus } = useMixer();
  const [open, setOpen] = useState<Effect | null>(null);
  const s = signal(level, sens);
  // the strongest knock-on changes: chemicals you did not touch that moved anyway
  const ripples = CHEMS.filter((c) => Math.abs(supply[c] - 1) < 0.03 && Math.abs(level[c] - 1) > 0.04).sort((a, b) => Math.abs(level[b] - 1) - Math.abs(level[a] - 1)).slice(0, 3)
    .map((c) => ({ c, l: LINKS.filter((l) => l.to === c && Math.sign(l.w * (s[l.from] - 1)) === Math.sign(level[c] - 1)).sort((a, b) => Math.abs(b.w * (s[b.from] - 1)) - Math.abs(a.w * (s[a.from] - 1)))[0] }));
  return (
    <>
      <div className="effects">
        {EFFECTS.map((e) => {
          const v = effect(e, s), i = EFFECT_INFO[e], b = band(v), why = reasons(e, s);
          const good = b === 2 || (i.best === 'high' && b > 2);
          return (
            <div key={e}>
              <button className={`eff ${good ? '' : b === 0 || b === 4 ? 'far' : 'off'}`} aria-expanded={open === e} onClick={() => setOpen(open === e ? null : e)}>
                <span>{i.name}</span><b>{i.words[b]}</b>
                <i className="bar"><i className="mid" /><i className="dot" style={{ left: `${v * 50}%` }} /></i>
              </button>
              {open === e && <p className="eff-why">{why.length ? why.slice(0, 3).map((r) => <span key={r.chem} style={{ ['--c' as string]: CHEM_INFO[r.chem].color }}>{CHEM_INFO[r.chem].name} at {pct(s[r.chem])} {r.by > 0 ? 'raises' : 'lowers'} it</span>) : 'Nothing is pushing on it right now.'}</p>}
            </div>
          );
        })}
      </div>
      {ripples.length > 0 && (
        <>
          <h3>Knock-on effects</h3>
          <ul className="mix-why">{ripples.map(({ c, l }) => <li key={c} className={level[c] > 1 ? 'up' : 'down'}><b>{CHEM_INFO[c].name} {level[c] > 1 ? 'rose' : 'fell'} to {pct(level[c])}.</b> {l?.why}</li>)}</ul>
        </>
      )}
      {Math.abs(supply[focus] - 1) > 0.04 && <p className="mix-focus" style={{ ['--c' as string]: CHEM_INFO[focus].color }}><b>{supply[focus] > 1 ? 'More' : 'Less'} {CHEM_INFO[focus].name.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}:</b> {supply[focus] > 1 ? CHEM_INFO[focus].more : CHEM_INFO[focus].less}</p>}
    </>
  );
}

/** the info panel while mixing (wide screens) */
export function MixResults() {
  return (
    <div className="mix-panel">
      <div className="eyebrow">Cause and effect</div>
      <h2>What changes</h2>
      <p className="hint">Press any effect to see what is causing it.</p>
      <Effects />
      <h2 className="second">How they push on each other</h2>
      <Network />
      <p className="hint">{MIX_NOTE}</p>
    </div>
  );
}

export function Mixer() {
  const open = useSystems((s) => s.mixer);
  const sel = useCore((s) => s.selection.systems);
  const mode = useSystems((s) => s.mode);
  const tour = useCore((s) => s.tourStep);
  const [tab, setTab] = useState<'mix' | 'effects' | 'net'>('mix');
  const [small, setSmall] = useState(phone);
  useEffect(() => { const f = () => setSmall(phone()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  useEffect(() => {
    if (!open) return;
    let raf = 0, last = performance.now();
    const loop = (t: number) => { useMixer.getState().tick(Math.min(0.1, (t - last) / 1000)); last = t; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [open]);
  // picking a single system, the pathways, or the tour closes the mixer
  useEffect(() => { if (open && (sel || mode !== 'chemical' || tour !== null)) closeMixer(); }, [open, sel, mode, tour]);
  useEffect(() => { document.querySelector('.app')?.classList.toggle('mix-open', open); return () => { document.querySelector('.app')?.classList.remove('mix-open'); }; }, [open]);
  useEffect(() => () => closeMixer(), []);
  if (!open) return null;
  return (
    <section className="lab mixer" aria-label="Chemistry mixer" style={{ ['--c' as string]: '#ffc247' }}>
      <div className="player-head"><b>Mix the chemistry</b><button onClick={closeMixer} aria-label="Close">✕</button></div>
      {small && (
        <div className="seg wide" role="tablist">
          {([['mix', 'Mix'], ['effects', 'Effects'], ['net', 'Interplay']] as const).map(([id, n]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{n}</button>)}
        </div>
      )}
      {!small || tab === 'mix' ? <Controls /> : tab === 'effects' ? <Effects /> : <Network />}
      {small && <small className="tagline">{MIX_NOTE}</small>}
    </section>
  );
}
