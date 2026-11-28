import { z } from 'zod';

export const MAX_QUANTITY = 50;

export const addItemSchema = z.strictObject({
  variantId: z.uuid({ message: 'Invalid variant' }),
  quantity: z.number().int().min(1, 'Choose at least 1').max(MAX_QUANTITY, `At most ${MAX_QUANTITY} of one item`).default(1),
  designAssetIds: z.array(z.uuid()).max(10).optional(),
});

export const updateItemSchema = z.strictObject({
  quantity: z.number().int().min(1, 'Choose at least 1').max(MAX_QUANTITY, `At most ${MAX_QUANTITY} of one item`),
});

export const idParam = z.uuid({ message: 'Invalid id' });

export type AddItemInput = z.infer<typeof addItemSchema>;
