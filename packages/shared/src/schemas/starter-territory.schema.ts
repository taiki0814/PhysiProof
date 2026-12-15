import { z } from 'zod';
import { territoryGeometrySchema } from './team-battle.schema';

export const starterPointSchema = z.tuple([z.number().min(20).max(46), z.number().min(122).max(154)]);
const prefectureCode = z.string().regex(/^JP-(0[1-9]|[1-3][0-9]|4[0-7])$/);
export const STARTER_TERRITORY_LIMITS = { maxPublished:2048, maxCandidates:100, maxVertices:64,
  maxWidthM:1500, maxAreaSqm:1_000_000 } as const;
export const STARTER_AREA_SIZES = [
  {value:'medium',label:'標準（1万〜10万㎡）',min:10_000,max:100_000},
  {value:'large',label:'大きめ（3万〜100万㎡）',min:30_000,max:1_000_000},
  {value:'mixed',label:'大小を混ぜる（3千〜100万㎡）',min:3_000,max:1_000_000},
] as const;
export const starterOutlineSchema = z.array(starterPointSchema).min(3).max(STARTER_TERRITORY_LIMITS.maxVertices);
export const starterPreviewSchema = z.object({ prefecture: prefectureCode,
  count:z.number().int().min(1).max(STARTER_TERRITORY_LIMITS.maxCandidates),
  size:z.enum(['medium','large','mixed']).default('medium'),
}).strict();
export type StarterAreaSize = z.infer<typeof starterPreviewSchema>['size'];
export const STARTER_NATIONWIDE_COUNT = 20;
export const starterPopulateSchema = z.object({operation_id:z.string().uuid(),prefecture:prefectureCode}).strict();
export const publishStarterTerritoriesSchema = z.object({ outlines: z.array(starterOutlineSchema).min(1).max(STARTER_TERRITORY_LIMITS.maxCandidates) }).strict();
export const starterTerritorySchema = z.object({
  id: z.string().uuid(),
  geometry: territoryGeometrySchema,
  area_sqm: z.number().positive(),
  created_at: z.string(),
});
export type StarterPoint = z.infer<typeof starterPointSchema>;
export type StarterTerritory = z.infer<typeof starterTerritorySchema>;
