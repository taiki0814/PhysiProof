import {z} from 'zod';
import {uniformAssetRefSchema} from './uniform-studio.schema';

// These milestones match existing running-title thresholds. Distances are meters.
export const DISTANCE_EMBLEMS = [
  {id:'first-step',name:'はじまりの一歩',required_distance_m:1_000},
  {id:'city-strider',name:'街を駆ける者',required_distance_m:10_000},
  {id:'wind-chaser',name:'風を追う者',required_distance_m:100_000},
  {id:'horizon-traveler',name:'地平線の旅人',required_distance_m:500_000},
  {id:'world-wings',name:'世界を巡る翼',required_distance_m:2_000_000},
  {id:'endless-footprints',name:'果てなき足跡',required_distance_m:10_000_000},
] as const;
export const distanceEmblemSchema=z.object({
  id:z.enum(['first-step','city-strider','wind-chaser','horizon-traveler','world-wings','endless-footprints']),
  name:z.string(),required_distance_m:z.number().positive(),asset:uniformAssetRefSchema,
  unlocked_at:z.string().nullable(),
});
export type DistanceEmblem=z.infer<typeof distanceEmblemSchema>;
export const distanceEmblemInventorySchema=z.object({
  total_distance_m:z.number().finite().nonnegative(),items:z.array(distanceEmblemSchema).max(6),
});
export const distanceEmblemAssetId=(id:typeof DISTANCE_EMBLEMS[number]['id'])=>'reward-distance-'+id;
