/**
 * Prize Validators
 */

import { z } from 'zod';

const tierEnum = z.enum(['doorprize', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'grand']);

export const createPrizeSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Name is required'),
    description: z.string().optional(),
    value: z.number().positive('Value must be positive'),
    currency: z.string().length(3).optional(),
    quantity: z.number().int().positive('Quantity must be positive'),
    imageUrl: z.string().optional(),
    sponsor: z.string().optional(),
    tier: tierEnum,
    probability: z.number().min(0).optional(),
  }),
});

export const updatePrizeSchema = z.object({
  body: z.object({
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    value: z.number().positive().optional(),
    currency: z.string().length(3).optional(),
    quantity: z.number().int().positive().optional(),
    imageUrl: z.string().optional(),
    sponsor: z.string().optional(),
    tier: tierEnum.optional(),
    probability: z.number().min(0).optional(),
    isActive: z.boolean().optional(),
  }),
});

export const bulkDeletePrizesSchema = z.object({
  body: z.object({
    ids: z
      .array(z.string().uuid('ID hadiah tidak valid'))
      .min(1, 'Pilih minimal satu hadiah')
      .max(100, 'Maksimal 100 hadiah sekali hapus'),
  }),
});
