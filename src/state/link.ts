import { SEARCH_INDEX } from '../content/searchIndex';
import { SCENARIOS } from '../content/scenarios';
import { LEVELS, type LevelId } from './store';

/** What a shared address points at: a level, maybe something selected on it, maybe a scenario. */
export interface Link { level: LevelId; select: string | null; play: string | null }

/** read an address; anything unknown is ignored rather than trusted */
export function parseLink(query: string): Link {
  const q = new URLSearchParams(query);
  const play = (q.get('play') === 'see' || q.get('play') === 'body' || q.get('play') === 'mix' || SCENARIOS.some((s) => s.id === q.get('play'))) ? q.get('play') : null;
  const asked = q.get('level');
  const level = play === 'mix' ? 'systems' : play ? 'brain' : LEVELS.find((l) => l.id === asked)?.id ?? 'brain';
  const select = !play && SEARCH_INDEX.some((e) => e.level === level && e.id === q.get('select')) ? q.get('select') : null;
  return { level, select, play };
}

/** the shortest address for a view; the plain front page has no query at all */
export function linkQuery({ level, select, play }: Link): string {
  if (play) return `?play=${play}`;
  if (level === 'brain' && !select) return '';
  return `?level=${level}${select ? `&select=${select}` : ''}`;
}
