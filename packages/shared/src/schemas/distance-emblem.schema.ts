import {z} from 'zod';
import {uniformAssetRefSchema} from './uniform-studio.schema';

// Initial seed/artwork definitions only. Live reward rules are managed in D1.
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

export const DISTANCE_REWARD_LIMIT=200;
export const distanceRewardIdSchema=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const distanceRewardFields=z.object({
  name:z.string().trim().min(1).max(40),kind:z.enum(['emblem','pattern','title']),
  required_distance_m:z.number().int().min(10).max(100_000_000).multipleOf(10),
  asset:uniformAssetRefSchema.nullable(),
});
const validDistanceReward=(v:{kind:string;asset:unknown})=>v.kind==='title'?!v.asset:!!v.asset;
export const saveDistanceRewardSchema=distanceRewardFields.extend({revision:z.number().int().nonnegative()}).strict()
  .refine(validDistanceReward,'種類に対応する報酬専用素材を選択してください。');
export const distanceRewardFormSchema=distanceRewardFields.omit({required_distance_m:true}).extend({
  required_distance_km:z.number().finite().min(.01).max(100_000).multipleOf(.01),revision:z.number().int().nonnegative(),
}).strict().refine(validDistanceReward,'種類に対応する報酬専用素材を選択してください。');
export const managedDistanceRewardSchema=distanceRewardFields.extend({id:distanceRewardIdSchema,revision:z.number().int().positive()}).strict()
  .refine(validDistanceReward,'報酬の種類と内容が一致しません。');
export const distanceRewardListSchema=z.object({items:z.array(managedDistanceRewardSchema).max(DISTANCE_REWARD_LIMIT)});
export const distanceRewardInventorySchema=z.object({
  total_distance_m:z.number().finite().nonnegative(),equipped_title:distanceRewardIdSchema.nullable(),
  items:z.array(distanceRewardFields.extend({id:distanceRewardIdSchema,revision:z.number().int().positive(),
    unlocked_at:z.string().nullable(),retired:z.boolean(),changed:z.boolean()}).strict().refine(validDistanceReward)),
});
export const distanceRewardRevisionSchema=z.object({revision:z.number().int().positive()}).strict();
export const equipDistanceTitleSchema=z.object({reward_id:distanceRewardIdSchema.nullable()}).strict();
export type SaveDistanceReward=z.infer<typeof saveDistanceRewardSchema>;
export type DistanceRewardForm=z.infer<typeof distanceRewardFormSchema>;
export type ManagedDistanceReward=z.infer<typeof managedDistanceRewardSchema>;
