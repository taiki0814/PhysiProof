import type { D1Database } from '@cloudflare/workers-types';
import { chestPlacementSettingsSchema } from '@my-app/shared';
import { chestCandidates } from '../data/chestCandidates';
import { metresBetween, type SpotPosition } from './battleSpots';

export async function chestPlacementSettings(db: D1Database) {
  return chestPlacementSettingsSchema.parse(await db.prepare('SELECT personal_count,battle_count,revision FROM chest_placement_settings WHERE id=1').first());
}

/** Equal chance per occupied 8km cell, then one candidate per cell per round.
 * Islands are separate cells; no bounding-box points or unverified road data. */
export function chooseChestPositions(code: string, count: number, existing: SpotPosition[] = [], random = Math.random) {
  const groups = new Map<string, SpotPosition[]>();
  const cell = (p: SpotPosition) => `${Math.floor(p.latitude * 111195 / 8000)},${Math.floor(p.longitude * 91000 / 8000)}`;
  for (const [latitude, longitude] of chestCandidates[code] ?? []) {
    const p = { latitude, longitude }, key = cell(p);
    const group = groups.get(key) ?? []; group.push(p); groups.set(key, group);
  }
  const selected = [...existing], occupancy = new Map<string, number>();
  for (const p of existing) occupancy.set(cell(p), (occupancy.get(cell(p)) ?? 0) + 1);
  while (selected.length < count && groups.size) {
    const least = Math.min(...[...groups.keys()].map(key => occupancy.get(key) ?? 0));
    const keys = [...groups.keys()].filter(key => (occupancy.get(key) ?? 0) === least);
    const key = keys[Math.floor(random() * keys.length)], pool = groups.get(key)!;
    let accepted = false;
    while (pool.length) {
      const [p] = pool.splice(Math.floor(random() * pool.length), 1);
      if (selected.every(other => metresBetween(p, other) >= 750)) {
        selected.push(p); occupancy.set(key, least + 1); accepted = true; break;
      }
    }
    if (!pool.length || !accepted) groups.delete(key);
  }
  return selected.slice(existing.length);
}
