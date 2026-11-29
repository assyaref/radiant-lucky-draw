import { z } from 'zod';

export const nameSpinSchema = z.object({
  body: z
    .object({
      names: z
        .array(z.string().max(100, 'Nama maksimal 100 karakter'))
        .max(5000, 'Maksimal 5000 nama')
        .default([]),
      prizeId: z.string().uuid('ID hadiah tidak valid').optional(),
      prizeName: z.string().trim().max(200).optional(),
      title: z.string().trim().max(120).optional(),
      randomPrize: z.boolean().optional(),
      prizeList: z.array(z.string().max(200, 'Nama hadiah maksimal 200 karakter')).optional(),
      displayMode: z.enum(['single', 'dual', 'prize']).optional(),
    })
    .refine((b) => b.displayMode === 'prize' || b.names.length >= 2, {
      message: 'Masukkan minimal 2 nama',
      path: ['names'],
    }),
});
