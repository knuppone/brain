import { useState } from 'react';
import { useCore } from '../state/store';
import { useBrain } from '../state/brainState';
import { areasOf, DEEP, LOBES, type Structure } from '../content/regions';
import { BORDERS_NOTE, FUNCTION_GROUPS, functionsIn } from '../content/functions';

const GROUPS = ['Diencephalon', 'Limbic system', 'Basal ganglia', 'Hindbrain', 'Brainstem', 'White matter', 'Fluid spaces'];

const Eye = ({ off }: { off: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);
const Solo = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="3.2" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
  </svg>
);

function Node({ s, depth, children }: { s: Structure; depth: number; children?: Structure[] }) {
  const select = useCore((c) => c.select);
  const hoverName = useCore((c) => c.hover?.text);
  const hidden = useBrain((b) => b.hidden.includes(s.id));
  const isolated = useBrain((b) => b.isolated === s.id);
  const [open, setOpen] = useState(false);
  const b = useBrain.getState();
  const hasKids = !!children?.length;
  return (
    <>
      <div className={`tree-row ${hidden ? 'off' : ''} ${hoverName === s.name ? 'hot' : ''}`} style={{ paddingLeft: 6 + depth * 18 }}
        onPointerEnter={() => b.set({ uiHover: s.id })} onPointerLeave={() => useBrain.getState().set({ uiHover: null })}>
        {hasKids ? (
          <button className="tree-twist" aria-expanded={open} aria-label={open ? `Collapse ${s.name}` : `Expand ${s.name}`}
            onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</button>
        ) : <span className="tree-twist" />}
        <button className="tree-main" onClick={() => select('brain', s.id)}>
          <i style={{ background: s.color }} />
          <span><b>{s.name}</b>{depth === 0 && <small>{s.tagline}</small>}</span>
        </button>
        <span className="tree-acts">
          <button className={isolated ? 'on' : ''} title={isolated ? 'Show everything again' : 'Show only this'}
            aria-label={isolated ? 'Show everything again' : `Show only ${s.name}`}
            onClick={() => b.set({ isolated: isolated ? null : s.id })}><Solo /></button>
          <button className={hidden ? 'on' : ''} title={hidden ? 'Show' : 'Hide'} aria-label={hidden ? `Show ${s.name}` : `Hide ${s.name}`}
            onClick={() => b.toggleHidden(s.id)}><Eye off={hidden} /></button>
        </span>
      </div>
      {open && children?.map((k) => <Node key={k.id} s={k} depth={depth + 1} />)}
    </>
  );
}

/** every structure of the brain as a collapsible list: select, hide, or show alone */
export function StructureTree() {
  const [by, setBy] = useState<'job' | 'lobe'>(() => { const l = useBrain.getState().look; return l === 'lobes' || l === 'areas' ? 'lobe' : 'job'; });
  // the list and the colours on the brain tell the same story
  const sort = (v: 'job' | 'lobe') => { setBy(v); useBrain.getState().set({ look: v === 'job' ? 'functions' : 'lobes' }); };
  const dirty = useBrain((b) => b.hidden.length > 0 || !!b.isolated);
  return (
    <div className="tree">
      <div className="tree-head">
        <div className="seg wide" role="radiogroup" aria-label="Group the cortex">
          <button role="radio" aria-checked={by === 'job'} className={by === 'job' ? 'on' : ''} onClick={() => sort('job')}>Cortex by function</button>
          <button role="radio" aria-checked={by === 'lobe'} className={by === 'lobe' ? 'on' : ''} onClick={() => sort('lobe')}>By lobe</button>
        </div>
        {dirty && <button className="tree-reset" onClick={() => useBrain.getState().set({ hidden: [], isolated: null })}>Show all</button>}
      </div>
      {by === 'lobe' ? LOBES.map((l) => <Node key={l.id} s={l} depth={0} children={areasOf(l.id)} />) : (
        <>
          {FUNCTION_GROUPS.map((g) => (
            <div key={g.id}>
              <div className="tree-head"><h3>{g.name}</h3></div>
              {functionsIn(g.id).map((f) => <Node key={f.id} s={f} depth={0} />)}
            </div>
          ))}
          <p className="hint">{BORDERS_NOTE}</p>
        </>
      )}
      {GROUPS.map((g) => {
        const items = DEEP.filter((d) => d.parent === g);
        if (!items.length) return null;
        return (
          <div key={g}>
            <div className="tree-head"><h3>{g}</h3></div>
            {items.map((d) => <Node key={d.id} s={d} depth={0} />)}
          </div>
        );
      })}
    </div>
  );
}
