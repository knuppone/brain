import { useEffect } from 'react';
import { SCENARIOS } from '../content/scenarios';
import { useBrain } from '../state/brainState';
import { useCore } from '../state/store';
import { startFindIt } from './FindIt';
import { openLab } from './Labs';
import { openMixer } from './Mixer';
import { tap } from './touch';

export function startScenario(id: string) {
  useCore.getState().select('brain', null);
  // on a phone the sheet would cover the show
  if (window.innerWidth <= 860) useCore.getState().set({ panelOpen: false });
  useBrain.getState().set({ lab: null, paint: [], spots: [], scenario: { id, step: 0, playing: true }, explode: 0, clipAxis: 'none', hidden: [], isolated: null, showLeft: true, showRight: true });
}

/** cards for the everyday moments, plus the way into the find-it game */
export function ScenarioPanel() {
  const active = useBrain((b) => b.scenario?.id);
  return (
    <div className="moments">
      <h3>Try it yourself</h3>
      <button className="moment" style={{ ['--c' as string]: '#5a8dff' }} onClick={() => openLab('see')}>
        <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg></span>
        <span><b>How you see</b><small>Follow a picture through V1, V2, V4 and MT</small></span>
      </button>
      <button className="moment" style={{ ['--c' as string]: '#f0605a' }} onClick={() => openLab('body')}>
        <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><circle cx="12" cy="4.5" r="2.5" /><path d="M12 8v7M5 10l7-1 7 1M8.5 21l3.5-6 3.5 6" /></svg></span>
        <span><b>Your body on the brain</b><small>Touch a hand, see its motor and touch cortex</small></span>
      </button>
      <button className="moment" style={{ ['--c' as string]: '#ffc247' }} onClick={() => { useCore.getState().goTo('systems'); openMixer(); }}>
        <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><path d="M6 3v18M12 3v18M18 3v18" /><circle cx="6" cy="9" r="2.4" fill="var(--bg)" /><circle cx="12" cy="15" r="2.4" fill="var(--bg)" /><circle cx="18" cy="7" r="2.4" fill="var(--bg)" /></svg></span>
        <span><b>Mix the chemistry</b><small>What if dopamine goes up?</small></span>
      </button>
      <h3>Your brain, in action</h3>
      {SCENARIOS.map((s) => (
        <button key={s.id} className={`moment ${active === s.id ? 'on' : ''}`} style={{ ['--c' as string]: s.color }} onClick={() => startScenario(s.id)}>
          <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={s.icon} /></svg></span>
          <span><b>{s.name}</b><small>{s.line}</small></span>
        </button>
      ))}
      <h3>Test yourself</h3>
      <button className="moment find" onClick={startFindIt}>
        <span className="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 1v4M12 19v4M1 12h4M19 12h4" /></svg></span>
        <span><b>Find it on the brain</b><small>{tap('We name the job, you click the place')}</small></span>
      </button>
    </div>
  );
}

const STEP_MS = 5200;

/** plays a scenario: lights the regions of each step and explains it */
export function ScenarioPlayer() {
  const sc = useBrain((b) => b.scenario);
  const s = sc ? SCENARIOS.find((x) => x.id === sc.id) : undefined;
  const step = s?.steps[sc!.step];
  const last = s ? sc!.step === s.steps.length - 1 : false;
  const go = (patch: Partial<NonNullable<typeof sc>>) => useBrain.getState().set({ scenario: { ...useBrain.getState().scenario!, ...patch } });
  const stop = () => useBrain.getState().set({ scenario: null, highlight: [] });

  useEffect(() => { if (step) useBrain.getState().set({ highlight: step.regions }); }, [step]);
  useEffect(() => () => useBrain.getState().set({ scenario: null, highlight: [] }), []);
  useEffect(() => {
    if (!sc?.playing) return;
    const t = setTimeout(() => (last ? go({ playing: false }) : go({ step: sc.step + 1 })), STEP_MS);
    return () => clearTimeout(t);
  }, [sc?.id, sc?.step, sc?.playing, last]);
  // choosing a structure, or starting the tour, ends the show
  useEffect(() => useCore.subscribe((n, p) => {
    if (!useBrain.getState().scenario) return;
    if ((n.selection.brain && n.selection.brain !== p.selection.brain) || (n.tourStep !== null && p.tourStep === null)) stop();
  }), []);

  if (!s || !step) return null;
  return (
    <div className="player" role="region" aria-label={s.name} aria-live="polite" style={{ ['--c' as string]: s.color }}>
      <div className="player-head"><span>{s.name}</span><button onClick={stop} aria-label="Close">✕</button></div>
      <div className="player-bars">
        {s.steps.map((x, i) => (
          <button key={x.title} aria-label={`Step ${i + 1}: ${x.title}`} onClick={() => go({ step: i, playing: false })}
            className={i < sc!.step ? 'done' : i === sc!.step ? `now ${sc!.playing ? 'run' : ''}` : ''}><i /></button>
        ))}
      </div>
      <h3>{step.title}</h3>
      <p>{step.text}</p>
      <div className="player-foot">
        <button className="btn" disabled={sc!.step === 0} onClick={() => go({ step: sc!.step - 1, playing: false })}>Back</button>
        <button className="btn primary" onClick={() => (last && !sc!.playing ? go({ step: 0, playing: true }) : go({ playing: !sc!.playing }))}>
          {sc!.playing ? 'Pause' : last ? 'Replay' : 'Play'}
        </button>
        <button className="btn" disabled={last} onClick={() => go({ step: sc!.step + 1, playing: false })}>Next</button>
        {last && s.pathway
          ? <button className="player-link" onClick={() => { stop(); useCore.getState().goTo('systems', s.pathway); }}>See the wiring →</button>
          : <small>Simplified: real steps overlap</small>}
      </div>
    </div>
  );
}
