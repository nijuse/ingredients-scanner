import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required'),
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  CORS_ORIGIN: z.string().default('*'),
  THROTTLE_TTL: z.coerce.number().int().positive().default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
  // Trust proxy: number of proxies or 'loopback'/'linklocal'/'uniquelocal'
  // Set to 0 to disable (default), or positive integer for number of trusted proxies
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

export type EnvConfig = z.infer<typeof envSchema>;

let validatedConfig: EnvConfig | null = null;

export function validateConfig(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const errors = result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('\n');
    throw new Error(`Environment validation failed:\n${errors}`);
  }
  validatedConfig = result.data;
  return result.data;
}

export function getConfig(): EnvConfig {
  if (!validatedConfig) {
    throw new Error('Config not validated yet. Call validateConfig() first.');
  }
  return validatedConfig;
}