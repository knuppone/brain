import { useEffect, useRef } from 'react';
import { SceneManager } from './scene/SceneManager';
import { createLevels } from './scene/levels';
import { LEVELS, levelIndex, useCore } from './state/store';
import { linkQuery, parseLink } from './state/link';
import { PANELS } from './ui/panels';
import { useBrain } from './state/brainState';
import { useTheme } from './state/theme';
import { DiveHint, HoverTip, Loading, ScaleRail, TopBar } from './ui/Chrome';
import { Overlays } from './ui/Overlays';
import { Labs, openLab } from './ui/Labs';
import { Mixer, openMixer } from './ui/Mixer';
import { useSystems } from './state/systemsState';
import { ViewWidget } from './ui/ViewWidget';
import { FindIt } from './ui/FindIt';
import { ScenarioPanel, ScenarioPlayer, startScenario } from './ui/ScenarioPanel';

declare global {
  interface Window { __brain?: Record<string, unknown> & { manager: SceneManager; core: typeof useCore } }
}

export function App() {
  const stageRef = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<SceneManager | null>(null);
  const level = useCore((s) => s.level);
  const panelOpen = useCore((s) => s.panelOpen);
  const set = useCore((s) => s.set);

  useEffect(() => {
    const manager = new SceneManager(stageRef.current!, fadeRef.current!);
    managerRef.current = manager;
    createLevels().forEach((l) => manager.register(l));
    const link = parseLink(location.search);
    let ready = false;
    void manager.start(link.level).then(() => {
      if (link.select) useCore.getState().select(link.level, link.select);
      if (link.play === 'mix') openMixer();
      else if (link.play === 'see' || link.play === 'body') openLab(link.play);
      else if (link.play) startScenario(link.play);
      ready = true;
    });
    // keep the address in step with the view, so copying it always shares what is on screen
    const sync = () => {
      if (!ready) return;
      const s = useCore.getState();
      const query = linkQuery({ level: s.level, select: s.selection[s.level], play: s.level === 'brain' ? useBrain.getState().lab ?? useBrain.getState().scenario?.id ?? null : s.level === 'systems' && useSystems.getState().mixer ? 'mix' : null });
      if (query !== location.search) history.replaceState(null, '', location.pathname + query);
    };
    const offCore = useCore.subscribe(sync), offBrain = useBrain.subscribe(sync), offSystems = useSystems.subscribe(sync);
    window.__brain = { manager, core: useCore, brain: useBrain, theme: useTheme };
    return () => { offCore(); offBrain(); offSystems(); manager.dispose(); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      const s = useCore.getState();
      if (e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); s.set({ searchOpen: true }); }
      else if (e.key === 'Escape') {
        if (s.searchOpen || s.aboutOpen || s.quizOpen) s.set({ searchOpen: false, aboutOpen: false, quizOpen: false });
        else if (s.selection[s.level]) s.select(s.level, null);
      } else if (e.key === 'r' || e.key === 'R') managerRef.current?.resetView();
      else if (e.key === ']' || e.key === '[') {
        const i = levelIndex(s.level) + (e.key === ']' ? 1 : -1);
        if (LEVELS[i]) s.goTo(LEVELS[i].id);
      } else if (/^[1-5]$/.test(e.key)) s.goTo(LEVELS[+e.key - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { Panel, Dock } = PANELS[level];
  return (
    <div className={`app ${panelOpen ? '' : 'panel-closed'}`} data-level={level}>
      <div className="stage" ref={stageRef} />
      <div className="fade" ref={fadeRef} />
      <TopBar onReset={() => managerRef.current?.resetView()} />
      <ScaleRail />
      <aside className={`panel ${panelOpen ? '' : 'closed'}`} aria-label="Details">
        <div className="panel-scroll" key={level}>
          <Panel />
        </div>
      </aside>
      <button className="tb-btn icon panel-toggle" style={{ right: panelOpen ? 'calc(var(--panel-w) + 22px)' : 14 }}
        onClick={() => set({ panelOpen: !panelOpen })} aria-label={panelOpen ? 'Hide details' : 'Show details'}
        title={panelOpen ? 'Hide details' : 'Show details'}>
        {panelOpen ? '›' : '‹'}
      </button>
      <div className="dock"><div className="dock-inner"><Dock /></div></div>
      {level === 'brain' && <ViewWidget />}
      {level === 'brain' && <FindIt />}
      {level === 'brain' && <ScenarioPlayer />}
      {level === 'brain' && <Labs />}
      {level === 'systems' && <Mixer />}
      {level === 'brain' && <aside className="left-col" aria-label="Your brain, in action"><ScenarioPanel /></aside>}
      <DiveHint />
      <HoverTip />
      <Overlays />
      <Loading />
    </div>
  );
}
