// Searching SCB's named areas (RegSO, such as Fisksätra) by name, each with its municipality from
// the first four digits of its code. The names load once, the first time someone searches.
import { KOMMUN_CODES } from '../../supabase/functions/_shared/data/kommunCodes';

export interface AreaHit { id: string; name: string; kommun: string }

/** "Fisksätra" and "fisksatra" alike: lower case, å ä ö kept, other marks and dashes as spaces */
const fold = (s: string) => s.toLocaleLowerCase('sv-SE').replace(/[-–,./]+/g, ' ').replace(/\s+/g, ' ').trim();

let index: Promise<(AreaHit & { key: string })[]> | null = null;
export function loadAreaIndex(): Promise<(AreaHit & { key: string })[]> {
  index ??= import('../../supabase/functions/_shared/data/regso')
    .then(({ REGSO }) => REGSO.r
      .map(([id, name]) => ({ id, name, kommun: KOMMUN_CODES[id.slice(0, 4)] ?? '', key: fold(name) }))
      .filter((a) => a.kommun))
    .catch((e) => { index = null; throw e; });
  return index;
}

/** The areas whose name has every word typed, those starting with it first; at most `limit` */
export function findAreas(all: (AreaHit & { key: string })[], query: string, limit = 8): AreaHit[] {
  const q = fold(query);
  if (q.length < 2) return [];
  const words = q.split(' ');
  return all
    .filter((a) => words.every((w) => a.key.includes(w)))
    .sort((a, b) => Number(!b.key.startsWith(q)) - Number(!a.key.startsWith(q))
      || Number(!b.key.split(' ').some((w) => w.startsWith(words[0]))) - Number(!a.key.split(' ').some((w) => w.startsWith(words[0])))
      || a.name.localeCompare(b.name, 'sv'))
    .slice(0, limit)
    .map(({ id, name, kommun }) => ({ id, name, kommun }));
}
