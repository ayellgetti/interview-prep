import { z } from 'zod';

// bcrypt ignores bytes past 72, so cap password length in bytes.
const password = z
  .string()
  .min(10, 'At least 10 characters')
  .refine((v) => new TextEncoder().encode(v).length <= 72, 'At most 72 bytes');

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password,
  name: z.string().trim().min(1).max(100),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(72),
});

export const forgotPasswordSchema = z.object({ email: registerSchema.shape.email });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password });
export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
