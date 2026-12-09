import {z} from 'zod';
import {uniformDesignSchema} from './uniform.schema';

export const rankingRowSchema = z.object({
  rank: z.number().int().nonnegative(), name: z.string(),
  avatar_id: z.string(), avatar_image: z.string().nullable().optional(),
  territories: z.number().nonnegative(), points: z.number(),
  // Only the equipped personal / common team design, never saved drafts.
  uniform: uniformDesignSchema.nullable().optional(),
});
export const rankingResponseSchema = z.object({ranking:z.array(rankingRowSchema)});
export type RankingRow = z.infer<typeof rankingRowSchema>;
