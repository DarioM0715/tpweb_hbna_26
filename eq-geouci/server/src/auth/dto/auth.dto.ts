import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1).describe('Usuario de la UCI'),
  password: z.string().min(1).describe('Contraseña de la UCI'),
});

export type LoginDto = z.infer<typeof loginSchema>;
