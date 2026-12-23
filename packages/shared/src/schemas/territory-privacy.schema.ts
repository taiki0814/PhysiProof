import { z } from 'zod';

const recipients = z.array(z.string().min(1).max(128)).max(50)
  .refine(ids => new Set(ids).size === ids.length);
export const territoryPrivacyUpdateSchema = z.object({
  worldwide: z.boolean(),
  shared_with: recipients,
  blocked: recipients,
  revision: z.number().int().nonnegative(),
});
