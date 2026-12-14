import { z } from 'zod';
import { territoryGeometrySchema } from './team-battle.schema';

export const starterPointSchema = z.tuple([z.number().min(20).max(46), z.number().min(122).max(154)]);
const prefectureCode = z.string().regex(/^JP-(0[1-9]|[1-3][0-9]|4[0-7])$/);
export const starterOutlineSchema = z.array(starterPointSchema).min(3).max(40);
export const starterPreviewSchema = z.object({ prefecture: prefectureCode, count: z.number().int().min(1).max(12) }).strict();
export const publishStarterTerritoriesSchema = z.object({ outlines: z.array(starterOutlineSchema).min(1).max(12) }).strict();
export const starterTerritorySchema = z.object({
  id: z.string().uuid(),
  geometry: territoryGeometrySchema,
  area_sqm: z.number().positive(),
  created_at: z.string(),
});
export type StarterPoint = z.infer<typeof starterPointSchema>;
export type StarterTerritory = z.infer<typeof starterTerritorySchema>;
