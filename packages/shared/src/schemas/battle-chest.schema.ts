import { z } from 'zod';
import { managedChestRewardSchema, mapChestSchema } from './map-chest.schema';

export const MAX_MAP_CHESTS = 128;
export const chestPlacementSettingsSchema = z.object({
  personal_count: z.number().int().min(1).max(MAX_MAP_CHESTS),
  battle_count: z.number().int().min(1).max(MAX_MAP_CHESTS),
  revision: z.number().int().positive(),
}).strict();
export type ChestPlacementSettings = z.infer<typeof chestPlacementSettingsSchema>;
export const battleChestOptionsSchema = z.object({
  settings: chestPlacementSettingsSchema,
  buffs: z.array(managedChestRewardSchema).max(200),
});
export type BattleChestOptions = z.infer<typeof battleChestOptionsSchema>;
export const battleChestRulesSchema = z.object({
  count: z.number().int().min(0).max(MAX_MAP_CHESTS),
  buffs: z.array(managedChestRewardSchema).max(200),
});
export const battleChestMapSchema = z.object({
  chests: z.array(mapChestSchema).max(MAX_MAP_CHESTS),
});
export const opponentSearchSchema = z.object({
  q: z.string().trim().max(80).default(''),
  friends_only: z.enum(['true', 'false']).default('false'),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();
export const opponentSearchResultSchema = z.object({
  teams: z.array(z.object({ id: z.string().uuid(), name: z.string(), has_friend: z.boolean() })).max(30),
  has_more: z.boolean(),
});
export type OpponentSearchResult = z.infer<typeof opponentSearchResultSchema>;
