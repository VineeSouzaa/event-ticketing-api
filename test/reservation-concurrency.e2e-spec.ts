import { faker } from '@faker-js/faker';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module';
import { AppException } from '../src/core/errors/app-exception';
import { ErrorCode } from '../src/core/errors/error-codes';
import { ReservationsService } from '../src/reservations/reservations.service';

// Core thesis #1 (ET-2): under concurrent holds, a tier is never oversold and a user never passes
// the per-event limit. Calls ReservationsService directly (no HTTP, no sign-in) against real
// Postgres. Lives in the e2e suite because it boots the whole AppModule.
//
// Each test must fail when the protection it targets is removed (checked by mutation):
//   - stock: drop `available >= :quantity` from the conditional UPDATE;
//   - per-user limit: drop the user-row lock.
// So every test also asserts WHY the losers failed: with the WHERE gone, the CHECK
// (available >= 0) still rejects the oversell, and only the error code tells the two apart.
describe('Reservations under concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let service: ReservationsService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get(DataSource);
    service = app.get(ReservationsService);
  });

  afterAll(async () => {
    await app.close();
  });

  // --- fixtures (parameterized: generated names may contain quotes, e.g. O'Connor) ---

  const createEvent = async () => {
    const [event] = await db.query<{ id: string }[]>(
      `INSERT INTO events (name, description, starts_at, status, venue, city, category)
       VALUES ($1, 'Concurrency test', now() + interval '30 days', 'published', 'Venue', 'City', 'Category')
       RETURNING id`,
      [faker.music.songName()],
    );
    return event.id;
  };

  const createTier = async (eventId: string, quantity: number) => {
    const [tier] = await db.query<{ id: string }[]>(
      `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
       VALUES ($1, 'VIP', 100, $2, $2)
       RETURNING id`,
      [eventId, quantity],
    );
    return tier.id;
  };

  const createUsers = async (count: number) => {
    const rows = await db.query<{ id: string }[]>(
      `INSERT INTO users (email, name)
       SELECT * FROM unnest($1::text[], $2::text[])
       RETURNING id`,
      [
        // randomUUID keeps emails unique; faker alone can repeat within a batch.
        Array.from({ length: count }, () => `${randomUUID()}@example.com`),
        Array.from({ length: count }, () => faker.person.fullName()),
      ],
    );
    return rows.map((row) => row.id);
  };

  // --- assertions ---

  const settle = async <T>(promises: Promise<T>[]) => {
    const results = await Promise.allSettled(promises);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results
      .filter((r) => r.status === 'rejected')
      .map((r) => r.reason as unknown);
    return { fulfilled, rejected };
  };

  // Every loser must have failed for the expected domain reason, never a database error.
  const expectAllRejectedWith = (reasons: unknown[], code: ErrorCode) => {
    for (const reason of reasons) {
      expect(reason).toBeInstanceOf(AppException);
      expect((reason as AppException).code).toBe(code);
    }
  };

  const availableOf = async (tierId: string) =>
    (
      await db.query<{ available: number }[]>(
        'SELECT available FROM ticket_tiers WHERE id = $1',
        [tierId],
      )
    )[0].available;

  // ADR v5, decision 6: available = total_quantity - quantity held by pending and paid reservations.
  const expectReconciled = async (tierId: string) => {
    const [row] = await db.query<
      { available: number; total: number; held: number }[]
    >(
      `SELECT t.available,
              t.total_quantity AS total,
              COALESCE(SUM(r.quantity) FILTER (WHERE r.status IN ('pending', 'paid')), 0)::int AS held
         FROM ticket_tiers t
         LEFT JOIN reservations r ON r.ticket_tier_id = t.id
        WHERE t.id = $1
        GROUP BY t.id`,
      [tierId],
    );
    expect(row.available).toBeGreaterThanOrEqual(0);
    expect(row.available).toBe(row.total - row.held);
  };

  // --- tests ---

  it('sells exactly the stock when many users race for one tier (AC #2)', async () => {
    const stock = 10;
    const tierId = await createTier(await createEvent(), stock);
    const users = await createUsers(30);

    const { fulfilled, rejected } = await settle(
      users.map((userId) =>
        service.createHold(userId, randomUUID(), {
          ticketTierId: tierId,
          quantity: 1,
        }),
      ),
    );

    expect(fulfilled).toHaveLength(stock);
    expect(rejected).toHaveLength(users.length - stock);
    expectAllRejectedWith(rejected, 'SOLD_OUT');
    expect(await availableOf(tierId)).toBe(0);
    await expectReconciled(tierId);
  });

  it('never lets one user pass 6 tickets per event with simultaneous requests (AC #3)', async () => {
    // Plenty of stock, so only the per-user limit can refuse a request.
    const tierId = await createTier(await createEvent(), 100);
    const [userId] = await createUsers(1);

    const { fulfilled, rejected } = await settle(
      Array.from({ length: 20 }, () =>
        service.createHold(userId, randomUUID(), {
          ticketTierId: tierId,
          quantity: 1,
        }),
      ),
    );

    expect(fulfilled).toHaveLength(6);
    expectAllRejectedWith(rejected, 'USER_EVENT_LIMIT_EXCEEDED');
    expect(await availableOf(tierId)).toBe(94);
    await expectReconciled(tierId);
  });

  it('keeps the counter reconciled after a mixed concurrent run (AC #4)', async () => {
    // Mixed quantities, more demand than stock, and some users firing several requests at once:
    // both protections are exercised in the same run.
    const eventId = await createEvent();
    const tierIds = [
      await createTier(eventId, 25),
      await createTier(eventId, 15),
    ];
    const users = await createUsers(15);

    const requests = users.flatMap((userId, i) =>
      Array.from({ length: 1 + (i % 3) }, (_, j) =>
        service.createHold(userId, randomUUID(), {
          ticketTierId: tierIds[(i + j) % tierIds.length],
          quantity: 1 + ((i + j) % 4),
        }),
      ),
    );
    const { fulfilled, rejected } = await settle(requests);

    expect(fulfilled.length).toBeGreaterThan(0);
    for (const reason of rejected) {
      expect(reason).toBeInstanceOf(AppException);
      expect(['SOLD_OUT', 'USER_EVENT_LIMIT_EXCEEDED']).toContain(
        (reason as AppException).code,
      );
    }
    for (const tierId of tierIds) {
      await expectReconciled(tierId);
    }
    const [overLimit] = await db.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM (
         SELECT r.user_id
           FROM reservations r
           JOIN ticket_tiers t ON t.id = r.ticket_tier_id
          WHERE t.event_id = $1 AND r.status IN ('pending', 'paid')
          GROUP BY r.user_id
         HAVING SUM(r.quantity) > 6
       ) AS over`,
      [eventId],
    );
    expect(overLimit.count).toBe(0);
  });
});
