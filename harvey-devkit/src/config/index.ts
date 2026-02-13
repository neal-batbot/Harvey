import crypto from 'node:crypto';

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.APP_URL ||
  'http://localhost:3000';

const authUrl =
  process.env.NEXT_PUBLIC_AUTH_URL ||
  process.env.AUTH_URL ||
  appUrl;

export const envConfigs = {
  app_url: appUrl,
  auth_url: authUrl,
  app_name: process.env.NEXT_PUBLIC_APP_NAME || 'Harvey DevKit',
  auth_secret: process.env.AUTH_SECRET || crypto.randomUUID(),
  database_url: process.env.DATABASE_URL || '',
  database_provider: process.env.DATABASE_PROVIDER || 'postgresql',
  db_singleton_enabled: process.env.DB_SINGLETON_ENABLED || 'true',
  db_max_connections: process.env.DB_MAX_CONNECTIONS || '1',
  locale: process.env.NEXT_PUBLIC_LOCALE || process.env.LOCALE || 'en',
  desktop_token_ttl_minutes:
    process.env.HARVEY_DESKTOP_TOKEN_TTL_MINUTES || '60',
  desktop_refresh_ttl_days:
    process.env.HARVEY_DESKTOP_REFRESH_TTL_DAYS || '30',
};
