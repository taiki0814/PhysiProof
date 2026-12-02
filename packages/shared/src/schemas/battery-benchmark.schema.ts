import {z} from 'zod';

export const batteryReadingSchema=z.object({
  at:z.number().int().nonnegative(), percent:z.number().min(0).max(100),
  charging:z.boolean(), source:z.enum(['battery_api','manual']),
});
export const batteryExperimentSchema=z.object({
  id:z.string().uuid(), app:z.string().min(1).max(80), device:z.string().max(120),
  conditions:z.string().max(500), start:batteryReadingSchema,
  end:batteryReadingSchema.nullable(), chargingObserved:z.boolean(),
});
export type BatteryReading=z.infer<typeof batteryReadingSchema>;
export type BatteryExperiment=z.infer<typeof batteryExperimentSchema>;
