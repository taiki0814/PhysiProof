import {z} from 'zod';
import {externalRouteGeometrySchema,externalRouteSourceSchema} from './external-route.schema';
export const ROUTE_CONTRIBUTION_CONSENT_VERSION=1;
export const routeContributionStatusSchema=z.enum(['pending','published','hidden']);
export const routeContributionSubmitSchema=z.object({
  id:z.string().uuid(),deletion_hash:z.string().regex(/^[a-f0-9]{64}$/),source_id:externalRouteSourceSchema,
  started_at_ms:z.number().int().positive().safe(),ended_at_ms:z.number().int().positive().safe(),segments:externalRouteGeometrySchema,
  ownership_confirm:z.literal(true),storage_consent:z.literal(true),public_consent:z.literal(true),consent_version:z.literal(ROUTE_CONTRIBUTION_CONSENT_VERSION),
}).strict().refine(r=>r.ended_at_ms>r.started_at_ms&&r.ended_at_ms-r.started_at_ms<=48*3600000,'走行日時を確認してください。');
export const routeContributionConsentSchema=z.object({ownership_confirm:z.boolean().refine(Boolean,'ご自身の記録であることを確認してください。'),public_consent:z.boolean().refine(Boolean,'保存・公開範囲を確認してください。')});
export const routeContributionKeySchema=z.object({id:z.string().uuid(),deletion_key:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export const routeContributionViewSchema=z.object({id:z.string().uuid(),status:routeContributionStatusSchema,source_id:externalRouteSourceSchema,expires_at_ms:z.number(),segments:externalRouteGeometrySchema});
export const routeContributionAdminItemSchema=routeContributionViewSchema.extend({sequence:z.number().int(),revision:z.number().int(),consent_version:z.number().int()});
export const routeContributionListSchema=z.object({routes:z.array(routeContributionAdminItemSchema).max(25),next_before:z.number().int().nullable()});
export const routeContributionQuerySchema=z.object({status:z.enum(['pending','published','hidden','all']).default('pending'),before:z.coerce.number().int().positive().safe().optional()});
export const routeContributionReviewSchema=z.object({revision:z.number().int().nonnegative(),decision:z.enum(['publish','hide','delete'])}).strict();
export type RouteContributionView=z.infer<typeof routeContributionViewSchema>;
export type RouteContributionList=z.infer<typeof routeContributionListSchema>;
