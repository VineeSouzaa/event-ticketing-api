import { startMongo, startPostgres } from './containers';

export default async function globalSetup() {
  const [databaseUrl, mongoUrl] = await Promise.all([
    startPostgres(),
    startMongo(),
  ]);
  process.env.DATABASE_URL = databaseUrl;
  process.env.MONGO_URL = mongoUrl;
  process.env.REDIS_URL = 'redis://localhost:6379';
}
