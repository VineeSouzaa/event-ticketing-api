import { startPostgres } from './containers';

export default async function globalSetup() {
  process.env.DATABASE_URL = await startPostgres();
}
