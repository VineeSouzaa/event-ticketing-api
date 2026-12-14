import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { MongoDBContainer } from '@testcontainers/mongodb';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedTestContainer } from 'testcontainers';

const POSTGRES_IMAGE = 'postgres:17-alpine';
const MONGO_IMAGE = 'mongo:7';

const projectRoot = resolve(__dirname, '../..');

type Registry = { started?: StartedTestContainer[] };
const registry = globalThis as Registry;

function track(container: StartedTestContainer) {
  (registry.started ??= []).push(container);
}

export async function startPostgres(): Promise<string> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();

  track(container);
  const url = container.getConnectionUri();

  try {
    execFileSync(
      process.execPath,
      [
        './node_modules/typeorm/cli-ts-node-commonjs.js',
        'migration:run',
        '-d',
        'src/core/database/data-source.ts',
      ],
      {
        cwd: projectRoot,
        env: { ...process.env, DATABASE_URL: url },
        stdio: 'pipe',
      },
    );
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: Buffer; stderr?: Buffer };

    throw new Error(
      `Migrations failed on the test database:\n${stdout?.toString()}\n${stderr?.toString()}`,
    );
  }

  return url;
}

export async function startMongo(): Promise<string> {
  const container = await new MongoDBContainer(MONGO_IMAGE).start();

  track(container);

  // why: the replica set advertises the container hostname, which the host cannot resolve
  // (EAI_AGAIN) without directConnection.
  return `${container.getConnectionString()}/?directConnection=true`;
}

export async function stopAll() {
  await Promise.all((registry.started ?? []).map((c) => c.stop()));
  registry.started = [];
}
