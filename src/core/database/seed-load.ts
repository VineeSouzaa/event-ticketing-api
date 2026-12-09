import { PasswordHasher } from '@nestjs/authentication';

import dataSource from './data-source';

// Load-test data only. Run with `pnpm seed:load` before every k6 run: it is idempotent and resets
// the load tier, so each run starts from the same state and results are comparable.
//   - LOAD_USERS users `load-user-NNN@example.com`, all with LOAD_PASSWORD (k6 signs them in once,
//     in setup());
//   - one published event with one tier of LOAD_TIER_QUANTITY units;
//   - reset: deletes every reservation on that tier and puts `available` back to the total.
// Prints the tier id for the k6 script (TIER_ID).
//
// Local credentials for a throwaway dataset, same spirit as the dev seed's test user.
export const LOAD_USERS = 200;
export const LOAD_PASSWORD = 'load-test-password-1';
const LOAD_EVENT_NAME = 'Load Test Event';
const LOAD_TIER_QUANTITY = 1000;

const emailOf = (n: number) =>
  `load-user-${String(n).padStart(3, '0')}@example.com`;

async function seedUsers() {
  // One hash shared by every load user: hashing is slow on purpose, and 200 identical passwords
  // need only one.
  const hash = await new PasswordHasher().hash(LOAD_PASSWORD);
  const emails = Array.from({ length: LOAD_USERS }, (_, i) => emailOf(i + 1));
  const inserted = await dataSource.query<{ id: string }[]>(
    `INSERT INTO users (email, name, password_hash)
     SELECT email, 'Load User', $2 FROM unnest($1::text[]) AS email
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [emails, hash],
  );
  console.log(
    `load users: ${inserted.length} created, ${LOAD_USERS - inserted.length} already existed`,
  );
}

async function seedTier(): Promise<string> {
  const [existing] = await dataSource.query<{ tier_id: string }[]>(
    `SELECT t.id AS tier_id
       FROM events e JOIN ticket_tiers t ON t.event_id = e.id
      WHERE e.name = $1`,
    [LOAD_EVENT_NAME],
  );
  if (existing) {
    return existing.tier_id;
  }
  const [event] = await dataSource.query<{ id: string }[]>(
    `INSERT INTO events (name, description, starts_at, venue, city, category, status)
     VALUES ($1, 'Target of the k6 load tests.', now() + interval '60 days',
             'Load Arena', 'São Paulo, SP', 'Load', 'published')
     RETURNING id`,
    [LOAD_EVENT_NAME],
  );
  const [tier] = await dataSource.query<{ id: string }[]>(
    `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
     VALUES ($1, 'Load Tier', 100, $2, $2)
     RETURNING id`,
    [event.id, LOAD_TIER_QUANTITY],
  );
  return tier.id;
}

async function resetTier(tierId: string) {
  await dataSource.transaction(async (manager) => {
    const deleted = await manager.query<[unknown[], number]>(
      'DELETE FROM reservations WHERE ticket_tier_id = $1',
      [tierId],
    );
    const [[tier]] = await manager.query<[{ available: number }[], number]>(
      'UPDATE ticket_tiers SET available = total_quantity WHERE id = $1 RETURNING available',
      [tierId],
    );
    console.log(
      `load tier: reset (${deleted[1]} reservations removed, available = ${tier.available})`,
    );
  });
}

async function main() {
  await dataSource.initialize();
  try {
    await seedUsers();
    const tierId = await seedTier();
    await resetTier(tierId);
    console.log(`TIER_ID=${tierId}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
