import { z } from 'zod';

export const notificationDeviceRegistrationSchema = z.object({
  token: z.string().min(1).max(4096).regex(/^[\x21-\x7e]+$/),
}).strict();
export const notificationDeviceBindingSchema = z.object({
  success: z.literal(true), binding_id: z.string().uuid(),
});
export const nativeNotificationStatusSchema = z.object({
  supported: z.boolean(),
  permission: z.enum(['granted', 'denied', 'not_requested']),
  token: z.string().min(1).max(4096).nullable(),
});
export type NativeNotificationStatus = z.infer<typeof nativeNotificationStatusSchema>;
