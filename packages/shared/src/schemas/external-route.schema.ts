import {z} from 'zod';
export const EXTERNAL_ROUTE_MAX_POINTS=1000;
export const EXTERNAL_ROUTE_MASK_METERS=500;
export const externalRouteSourceSchema=z.enum(['file.runkeeper','file.gpx']);
// Latitude/longitude order matches Leaflet. Never GeoJSON longitude/latitude.
export const externalRoutePointSchema=z.tuple([z.number().finite().min(-85).max(85),z.number().finite().min(-180).max(180)]);
export const externalRouteGeometrySchema=z.array(z.array(externalRoutePointSchema).min(2).max(EXTERNAL_ROUTE_MAX_POINTS)).min(1).max(32)
  .refine(s=>s.reduce((n,p)=>n+p.length,0)<=EXTERNAL_ROUTE_MAX_POINTS,'経路は合計1000点までです。');
export const externalRouteImportSchema=z.object({
  revision:z.number().int().nonnegative(),storage_consent:z.literal(true),
  route_id:z.string().regex(/^[a-f0-9]{64}$/),source_id:externalRouteSourceSchema,
  started_at_ms:z.number().int().positive().safe(),ended_at_ms:z.number().int().positive().safe(),
  segments:externalRouteGeometrySchema,
}).strict().refine(p=>p.ended_at_ms>p.started_at_ms&&p.ended_at_ms-p.started_at_ms<=48*3600000,'走行日時を確認してください。');
export const externalRouteMutationSchema=z.object({revision:z.number().int().nonnegative(),shared:z.boolean()}).strict();
export const externalRouteDeleteSchema=z.object({revision:z.number().int().nonnegative()}).strict();
export const externalRouteBoundsSchema=z.object({
  south:z.coerce.number().finite().min(-85).max(85),north:z.coerce.number().finite().min(-85).max(85),
  west:z.coerce.number().finite().min(-180).max(180),east:z.coerce.number().finite().min(-180).max(180),
}).strict().refine(b=>b.north>b.south&&b.east>b.west&&b.north-b.south<=2&&b.east-b.west<=2,'地図を拡大して再読み込みしてください。');
export const externalRouteOwnerSchema=z.object({route_id:z.string(),source_id:externalRouteSourceSchema,started_at_ms:z.number(),ended_at_ms:z.number(),distance_m:z.number(),shared:z.boolean(),can_share:z.boolean(),segments:externalRouteGeometrySchema});
export const externalRouteOwnerViewSchema=z.object({enabled:z.boolean(),revision:z.number().int(),routes:z.array(externalRouteOwnerSchema).max(50)});
export const externalRoutePublicViewSchema=z.object({routes:z.array(z.object({
  // Ephemeral response-local key; no account or stable activity identifier.
  key:z.number().int(),source_id:externalRouteSourceSchema,segments:externalRouteGeometrySchema,origin:z.enum(['member','contributed']).optional(),
}).strict()).max(50),truncated:z.boolean()}).strict();
export type ExternalRoutePoint=z.infer<typeof externalRoutePointSchema>;
export type ExternalRouteGeometry=z.infer<typeof externalRouteGeometrySchema>;
export type ExternalRouteImport=z.infer<typeof externalRouteImportSchema>;
export type ExternalRouteOwnerView=z.infer<typeof externalRouteOwnerViewSchema>;
export type ExternalRoutePublicView=z.infer<typeof externalRoutePublicViewSchema>;
