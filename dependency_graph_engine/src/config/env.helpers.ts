import type { SequelizeModuleOptions } from '@nestjs/sequelize';
import type { RedisOptions } from 'ioredis';

export function buildPostgresConnectionConfig(): SequelizeModuleOptions {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const useSsl =
    process.env.DATABASE_SSL === 'true' ||
    (Boolean(databaseUrl) && process.env.DATABASE_SSL !== 'false');

  const dialectOptions = useSsl
    ? { ssl: { require: true, rejectUnauthorized: false } }
    : undefined;

  if (databaseUrl) {
    return {
      dialect: 'postgres',
      uri: databaseUrl,
      dialectOptions,
    };
  }

  return {
    dialect: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'dge',
    password: process.env.DB_PASSWORD ?? 'dge_password',
    database: process.env.DB_NAME ?? 'dependency_graph',
    dialectOptions,
  };
}

export function buildRedisConnectionOptions(): RedisOptions {
  const redisUrl = process.env.REDIS_URL?.trim();

  if (redisUrl) {
    const parsed = new URL(redisUrl);
    const isTls = parsed.protocol === 'rediss:' || process.env.REDIS_TLS === 'true';

    return {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username || undefined,
      password: parsed.password || undefined,
      tls: isTls ? {} : undefined,
      maxRetriesPerRequest: null,
    };
  }

  return {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    tls: process.env.REDIS_TLS === 'true' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

