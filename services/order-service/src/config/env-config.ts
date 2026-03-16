import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load environment variables from .env file
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Define a schema for environment variables using Zod
const envSchema = z.object({
  // Application Config
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_NAME: z.string(),
  APP_PORT: z.string().regex(/^\d+$/).transform(Number),
  API_PREFIX: z.string(),
  FRONTEND_DOMAIN: z.string(),
  BACKEND_DOMAIN: z.string(),
  DOCS_URL: z.string(),
  CORS_ORIGIN: z.string(),
  COOKIE_SECRET: z.string(),

  // Database Config
  DB_HOST: z.string(),
  DB_PORT: z.string().regex(/^\d+$/).transform(Number),
  DB_USERNAME: z.string(),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string(),
});

export type EnvConfig = z.infer<typeof envSchema>;

// Validate environment variables and export the validated config
const validateEnv = () => {
  const validationResult = envSchema.safeParse(process.env);

  if (!validationResult.success) {
    console.error('Environment variable validation failed with the following errors: %s', z.formatError(validationResult.error));
    throw new Error('Invalid environment variables');
  } else {
    console.info('Environment variable validation succeeded.');
    return validationResult.data;
  }
}

export const envConfig = validateEnv();