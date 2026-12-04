import {z} from 'zod';
export const routeProposalPointSchema=z.tuple([z.number().finite().min(-80).max(80),z.number().finite().min(-180).max(180)]);
export const routeProposalFormSchema=z.object({distance_km:z.coerce.number().finite().min(.5,'0.5km以上で入力してください。').max(20,'20km以下で入力してください。'),location_consent:z.boolean().refine(v=>v,'位置情報の送信を確認してください。')});
export const routeProposalRequestSchema=z.object({start:routeProposalPointSchema,target_m:z.number().int().min(500).max(20000),located_at_ms:z.number().int().positive().safe(),location_consent:z.literal(true)}).strict();
export const routeProposalSchema=z.object({
  method:z.literal('pedestrian_distance_search'),provider:z.literal('fossgis'),
  target_m:z.number().int().min(500).max(20000),distance_m:z.number().finite().min(250).max(30000),
  coordinates:z.array(routeProposalPointSchema).min(2).max(10000),
  start_offset_m:z.number().finite().min(0).max(100),within_target:z.boolean(),
}).strict();
export type RouteProposal=z.infer<typeof routeProposalSchema>;
export type RouteProposalRequest=z.infer<typeof routeProposalRequestSchema>;
