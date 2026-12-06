import { z } from 'zod';
import { phoneSchema } from './auth.validators';
import { addressFields } from './order.validators';

export const profileSchema = z.strictObject({
  firstName: z.string().trim().min(1, 'Enter your first name').max(80, 'Use at most 80 characters'),
  lastName: z
    .string()
    .trim()
    .max(80, 'Use at most 80 characters')
    .nullable()
    .transform((v) => v || null),
  // An empty box clears the number.
  phone: z.union([z.literal('').transform(() => null), phoneSchema]).nullable(),
});

const labelSchema = z.enum(['HOME', 'WORK', 'OTHER']);

export const addressCreateSchema = z.strictObject({
  ...addressFields,
  label: labelSchema.default('HOME'),
  isDefault: z.boolean().default(false),
});

// An edit replaces every field; which address is the default has its own endpoint.
export const addressUpdateSchema = z.strictObject({ ...addressFields, label: labelSchema });

export const accountOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export const deleteAccountSchema = z.strictObject({ password: z.string().min(1, 'Enter your password').max(128) });

export type ProfileInput = z.infer<typeof profileSchema>;
export type AddressCreateInput = z.infer<typeof addressCreateSchema>;
export type AddressUpdateInput = z.infer<typeof addressUpdateSchema>;
