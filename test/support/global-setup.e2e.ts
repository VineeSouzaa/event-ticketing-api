import { startMongo, startPostgres } from './containers';

export default async function globalSetup() {
  const [databaseUrl, mongoUrl] = await Promise.all([
    startPostgres(),
    startMongo(),
  ]);

  process.env.DATABASE_URL = databaseUrl;
  process.env.MONGO_URL = mongoUrl;
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.PAYMENT_WEBHOOK_SECRET = 'e2e-webhook-secret-0123456789abcdef';
  process.env.HOLD_SWEEP_INTERVAL_MS = '3600000';
  process.env.AUTH_THROTTLE_LIMIT = '5';
}
