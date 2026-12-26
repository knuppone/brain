import { useEffect } from 'react';
import { create } from 'zustand';
import { FIND_IT, type FindItQuestion } from '../content/findit';
import { structureById } from '../content/regions';
import { brainPick, useBrain } from '../state/brainState';
import { useCore } from '../state/store';
import { tap } from './touch';

interface Game {
  rounds: FindItQuestion[];
  i: number;
  misses: number;
  score: number;
  note: { ok: boolean; text: string } | null;
}
const useGame = create<{ game: Game | null }>(() => ({ game: null }));

const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

/** ten questions, from whole lobes through areas to deep structures */
export function startFindIt() {
  const pick = (t: number, n: number) => shuffle(FIND_IT.filter((q) => q.tier === t)).slice(0, n);
  useCore.getState().select('brain', null);
  if (window.innerWidth <= 860) useCore.getState().set({ panelOpen: false });
  useBrain.getState().set({ scenario: null, lab: null, paint: [], spots: [], highlight: [], hidden: [], isolated: null, explode: 0, clipAxis: 'none', showLeft: true, showRight: true });
  useGame.setState({ game: { rounds: [...pick(1, 4), ...pick(2, 3), ...pick(3, 3)], i: 0, misses: 0, score: 0, note: null } });
}

export function FindIt() {
  const game = useGame((s) => s.game);
  const set = (p: Partial<Game>) => useGame.setState((s) => ({ game: s.game && { ...s.game, ...p } }));
  const stop = () => useGame.setState({ game: null });
  const q = game?.rounds[game.i];
  const playing = !!game;

  // set the stage for each question; deep ones need a see-through cortex
  useEffect(() => {
    if (!playing) return;
    useBrain.getState().set({ quizzing: q ? (q.tier === 2 ? 'functions' : 'lobes') : null, highlight: [], cortexOpacity: q?.tier === 3 ? 0.22 : 1 });
  }, [playing, q]);
  useEffect(() => {
    if (!playing) return;
    return () => useBrain.getState().set({ quizzing: null, highlight: [], cortexOpacity: 1 });
  }, [playing]);
  useEffect(() => () => stop(), []);

  useEffect(() => {
    if (!game || !q) return;
    brainPick.handler = (id) => {
      if (!id || game.note?.ok) return true;
      const target = structureById.get(q.answer)!;
      if (id === q.answer) {
        useBrain.getState().set({ highlight: [q.answer] });
        set({ score: game.score + (game.misses === 0 ? 1 : 0), note: { ok: true, text: `Yes, the ${target.name.toLowerCase()}. ${target.fact}` } });
      } else {
        const name = structureById.get(id)!.name;
        const misses = game.misses + 1;
        // after two misses, show where it is and turn the brain towards it
        if (misses >= 2) useBrain.getState().set({ highlight: [q.answer] });
        set({ misses, note: { ok: false, text: misses >= 2 ? `That was the ${name.toLowerCase()}. The one you want is lit up: ${tap('click')} it.` : `That is the ${name.toLowerCase()}. Try again.` } });
      }
      return true;
    };
    return () => { brainPick.handler = null; };
  }, [game, q]);

  if (!game) return null;
  if (!q) {
    return (
      <div className="findit" role="status">
        <div className="player-head"><span>Find it</span><button onClick={stop} aria-label="Close">✕</button></div>
        <h3>{game.score} of {game.rounds.length} on the first try</h3>
        <p>{game.score >= 8 ? 'You know your way around.' : 'Look around a little, then have another go.'}</p>
        <div className="player-foot"><button className="btn primary" onClick={startFindIt}>Play again</button><button className="btn" onClick={stop}>Done</button></div>
      </div>
    );
  }
  return (
    <div className={`findit ${game.note ? (game.note.ok ? 'ok' : 'no') : ''}`} role="status">
      <div className="player-head"><span>Find it · {game.i + 1} of {game.rounds.length}</span><button onClick={stop} aria-label="Close">✕</button></div>
      <h3>{tap('Click')} the part that {q.ask}</h3>
      {game.note && <p>{game.note.text}</p>}
      {game.note?.ok && (
        <div className="player-foot"><button className="btn primary" onClick={() => set({ i: game.i + 1, misses: 0, note: null })}>{game.i + 1 === game.rounds.length ? 'See score' : 'Next'}</button></div>
      )}
    </div>
  );
}
