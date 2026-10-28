import { randomUUID } from 'node:crypto';
import { Client, QueryResult } from 'pg';

describe('Reservation schema', () => {
  let client: Client;
  let defaultUser: QueryResult<{ id: string }>;
  let defaultUser2: QueryResult<{ id: string }>;
  let defaultTicketTier: QueryResult<{ id: string }>;
  let defaultEvent: QueryResult<{ id: string }>;

  const insertUser = ({ email, name }: { email: string; name: string }) =>
    client.query<{ id: string }>(
      `INSERT INTO users (email, name) VALUES ($1, $2) RETURNING id`,
      [email, name],
    );

  const insertEvent = ({
    name,
    description,
    starts_at,
    venue,
    status,
    city,
    category,
  }: {
    name: string;
    description: string;
    starts_at: string;
    venue: string;
    status: string;
    city: string;
    category: string;
  }) =>
    client.query<{ id: string }>(
      `INSERT INTO events (name, description, starts_at, venue, status, city, category)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [name, description, starts_at, venue, status, city, category],
    );

  const insertTicketTier = ({
    event_id,
    name,
    price,
    total_quantity,
    available,
  }: {
    event_id: string;
    name: string;
    price: number;
    total_quantity: number;
    available: number;
  }) =>
    client.query<{ id: string }>(
      `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [event_id, name, price, total_quantity, available],
    );

  beforeAll(async () => {
    client = new Client({ connectionString: process.env.DATABASE_URL });

    await client.connect();

    defaultUser = await insertUser({
      email: 'idem-a@example.com',
      name: 'same-user-key',
    });

    defaultUser2 = await insertUser({
      email: 'idem3-b@example.com',
      name: 'same-user-key',
    });

    defaultEvent = await insertEvent({
      name: 'idem',
      description: 'idem',
      starts_at: '2026-10-23T15:33:22.626Z',
      venue: 'idem',
      status: 'published',
      city: 'idem',
      category: 'idem',
    });

    defaultTicketTier = await insertTicketTier({
      event_id: defaultEvent.rows[0].id,
      name: 'idem',
      price: 1000,
      available: 1,
      total_quantity: 100,
    });
  });

  afterAll(async () => {
    await client.end();
  });

  it('has the agreed statuses, in order', async () => {
    const res = await client.query<{ label: string }>(
      `SELECT enumlabel AS label
         FROM pg_enum
         JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
        WHERE pg_type.typname = 'reservations_status_enum'
        ORDER BY enumsortorder`,
    );
    expect(res.rows.map((r) => r.label)).toEqual([
      'pending',
      'paid',
      'expired',
      'cancelled',
      'refund_required',
    ]);
  });

  it('stores the payment timestamp in paid_at', async () => {
    const res = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'reservations' AND column_name IN ('paid_at', 'confirmed_at')`,
    );
    expect(res.rows.map((r) => r.column_name)).toEqual(['paid_at']);
  });

  it('invalid status should throw error', async () => {
    await expect(
      client.query(
        `
     INSERT INTO reservations (user_id, idempotency_key, quantity, ticket_tier_id, status)
     VALUES ($1, $2, $3, $4, $5)
      `,
        [
          defaultUser.rows[0].id,
          'some_key',
          1,
          defaultTicketTier.rows[0].id,
          'INVALID_STATUS',
        ],
      ),
    ).rejects.toThrow(/invalid input value for enum reservations_status_enum/);
  });

  it('it should be just unique user_id and idempotency_key on reservations', async () => {
    await client.query(
      `INSERT INTO reservations (user_id, idempotency_key, quantity, ticket_tier_id)
      VALUES ($1, $2, $3, $4)
      RETURNING id`,
      [
        defaultUser.rows[0].id,
        'same-user-key',
        1,
        defaultTicketTier.rows[0].id,
      ],
    );
    await Promise.all([
      expect(
        client.query(
          `INSERT INTO reservations (user_id, idempotency_key, quantity, ticket_tier_id)
      VALUES ($1, $2, $3, $4)
      RETURNING id`,
          [
            defaultUser.rows[0].id,
            'same-user-key',
            1,
            defaultTicketTier.rows[0].id,
          ],
        ),
      ).rejects.toThrow(/UQ_reservations_user_idempotency_key/),

      expect(
        client.query(
          `INSERT INTO reservations (user_id, idempotency_key, quantity, ticket_tier_id)
      VALUES ($1, $2, $3, $4)
      RETURNING id`,
          [
            defaultUser2.rows[0].id,
            'same-user-key',
            1,
            defaultTicketTier.rows[0].id,
          ],
        ),
      ).resolves.toBeDefined(),
    ]);
  });

  it('rejects a quantity outside 1 to 6 (CHECK on reservations.quantity)', async () => {
    const reservation = await client.query<{ id: string }>(
      `INSERT INTO reservations (user_id, idempotency_key, quantity, ticket_tier_id)
      VALUES ($1, $2, $3, $4)
      RETURNING id`,
      [defaultUser.rows[0].id, randomUUID(), 1, defaultTicketTier.rows[0].id],
    );
    const setQuantity = (quantity: number) =>
      client.query('UPDATE reservations SET quantity = $1 WHERE id = $2', [
        quantity,
        reservation.rows[0].id,
      ]);

    await expect(setQuantity(0)).rejects.toThrow(/violates check constraint/);
    await expect(setQuantity(7)).rejects.toThrow(/violates check constraint/);

    // The boundaries are valid: the update has to really touch the row.
    expect((await setQuantity(1)).rowCount).toBe(1);
    expect((await setQuantity(6)).rowCount).toBe(1);
  });
});
