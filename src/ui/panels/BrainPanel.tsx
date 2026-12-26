import { isTouch } from '../touch';
import { useCore } from '../../state/store';
import { useBrain } from '../../state/brainState';
import { StructureTree } from '../StructureTree';
import { ScenarioPanel } from '../ScenarioPanel';
import { openLab } from '../Labs';
import { useState } from 'react';
import { BORDERS_NOTE, FUNCTION_GROUPS, FUNCTIONS } from '../../content/functions';
import { areasOf, DEEP, LOBES, structureById } from '../../content/regions';
import { Bullets, Callout, Chip, DiveCTA, Divider, Header, Row, Section, Segmented, Slider, Toggle } from '../kit';

export function BrainPanel() {
  const sel = useCore((s) => s.selection.brain);
  const select = useCore((s) => s.select);
  const goTo = useCore((s) => s.goTo);
  const s = sel ? structureById.get(sel) : null;
  const pick = (id: string | null) => select('brain', id);

  if (s) {
    const parent = s.kind === 'area' ? structureById.get(s.parent!) : null;
    const kids = s.kind === 'lobe' ? areasOf(s.id) : [];
    const fn = FUNCTIONS.find((f) => f.id === s.id);
    const eyebrow = fn ? `${FUNCTION_GROUPS.find((g) => g.id === fn.group)!.name} · ${parent!.name}` :
      s.kind === 'lobe' ? 'Cortex · lobe' : s.kind === 'area' ? `${parent?.name ?? 'Cortex'} · area` : s.parent ?? 'Structure';
    return (
      <>
        <Header eyebrow={eyebrow} color={s.color} title={s.name} lede={s.tagline}
          onBack={() => pick(fn ? null : parent ? parent.id : null)} backLabel={fn ? 'All areas' : parent ? parent.name : 'All structures'} />
        <Section title="What it does"><Bullets items={s.does} /></Section>
        {fn?.group === 'see' && <DiveCTA title="Try it: how you see" sub="Watch what each visual area does with a picture" onClick={() => openLab('see')} />}
        {(fn?.group === 'move' || fn?.group === 'touch') && <DiveCTA title="Try it: your body on the brain" sub="Touch a body part and find its patch" onClick={() => openLab('body')} />}
        <Section title="If it is damaged"><Callout kind="warn" label="Clinical clue">{s.damage}</Callout></Section>
        <Section title="Remember this"><Callout kind="fact" label="Did you know">{s.fact}</Callout></Section>
        {fn && <p className="hint">{BORDERS_NOTE}</p>}
        {kids.length > 0 && (
          <Section title={`Areas inside the ${s.name.toLowerCase()}`}>
            <div className="chips">
              {kids.map((k) => <Chip key={k.id} label={k.name} color={k.color} onClick={() => pick(k.id)} />)}
            </div>
          </Section>
        )}
        {!!s.connects?.length && (
          <Section title="Works closely with">
            <div className="chips">
              {s.connects.map((id) => structureById.get(id)).filter(Boolean).map((c) => (
                <Chip key={c!.id} label={c!.name} color={c!.color} onClick={() => pick(c!.id)} />
              ))}
            </div>
          </Section>
        )}
        <DiveCTA title="See how regions are wired" sub="Pathways and chemical systems" onClick={() => goTo('systems')} />
      </>
    );
  }
  return <BrainOverview />;
}

function BrainOverview() {
  const tab = useBrain((b) => b.tab);
  const goTo = useCore((c) => c.goTo);
  return (
    <>
      <Header eyebrow="Level 1 · Brain" title="One organ, many specialists"
        lede="About 1.4 kg and 86 billion neurons, floating in fluid inside the skull. Different regions do different jobs." />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'explore'} className={tab === 'explore' ? 'on' : ''}
          onClick={() => useBrain.getState().set({ tab: 'explore' })}>Explore</button>
        <button role="tab" aria-selected={tab === 'action'} className={tab === 'action' ? 'on' : ''}
          onClick={() => useBrain.getState().set({ tab: 'action' })}>In action</button>
      </div>
      {tab === 'explore' || window.innerWidth > 860 ? (
        <>
          <p className="hint">{isTouch ? 'Tap any part of the brain to learn about it. Double-tap a lobe to go deeper.' : 'Point at the brain to see what is there. Click to learn about it; double-click a lobe to go deeper.'}</p>
          <StructureTree />
        </>
      ) : <ScenarioPanel />}
      <DiveCTA title="Next: systems" sub="See how these regions talk to each other" onClick={() => goTo('systems')} />
      <p className="hint"><a href="./learn/">Read about every part, without the 3D</a> · <a href="./teachers/">For teachers</a></p>
    </>
  );
}

export function BrainDock() {
  const b = useBrain();
  const [more, setMore] = useState(false);
  const changed = b.hidden.length > 0 || !!b.isolated;
  return (
    <>
      <Segmented label="Look" value={b.look} onChange={(v) => b.set({ look: v })}
        options={[{ id: 'natural', label: 'Natural' }, { id: 'functions', label: 'Functions' }, { id: 'lobes', label: 'Lobes' }, { id: 'areas', label: 'Areas' }]} />
      <Divider />
      <Toggle label="Labels" on={b.labels} onChange={(v) => b.set({ labels: v })} />
      <Slider label="See inside" value={1 - b.cortexOpacity} onChange={(v) => b.set({ cortexOpacity: 1 - v })} />
      {changed && <button className="btn" onClick={() => b.set({ hidden: [], isolated: null })}>Show all</button>}
      <button className={`btn ${more ? 'on' : ''}`} aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button>
      {more && (
        <>
          <Divider />
          <Slider label="Pull apart" value={b.explode} onChange={(v) => b.set({ explode: v })} />
          <Toggle label="Left half" on={b.showLeft} onChange={(v) => b.set({ showLeft: v })} />
          <Toggle label="Right half" on={b.showRight} onChange={(v) => b.set({ showRight: v })} />
          <Segmented label="Slice" value={b.clipAxis} onChange={(v) => b.set({ clipAxis: v, clipPos: 0 })}
            options={[{ id: 'none', label: 'Off' }, { id: 'sagittal', label: 'Side' }, { id: 'coronal', label: 'Front' }, { id: 'axial', label: 'Top' }]} />
          {b.clipAxis !== 'none' && (
            <Slider label="" value={b.clipPos} min={-1} max={1} onChange={(v) => b.set({ clipPos: v })} />
          )}
        </>
      )}
    </>
  );
}
