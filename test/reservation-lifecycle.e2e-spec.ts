import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module';
import { signPayment } from '../src/reservations/payment-signature.guard';
import { ReservationsService } from '../src/reservations/reservations.service';

describe('Reservation lifecycle (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let service: ReservationsService;
  let origin: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.listen(0, '127.0.0.1');
    origin = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    db = app.get(DataSource);
    service = app.get(ReservationsService);
  });

  afterAll(async () => {
    await app.close();
  });

  const createTier = async (quantity: number, eventId?: string) => {
    const event =
      eventId ??
      (
        await db.query<{ id: string }[]>(
          `INSERT INTO events (name, description, starts_at, venue, city, category, status)
           VALUES ('E2E', 'E2E', now() + interval '30 days', 'V', 'C', 'Cat', 'published')
           RETURNING id`,
        )
      )[0].id;

    const [tier] = await db.query<{ id: string }[]>(
      `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
       VALUES ($1, 'Pista', 100, $2, $2)
       RETURNING id`,
      [event, quantity],
    );

    return tier.id;
  };

  const createUser = async () =>
    (
      await db.query<{ id: string }[]>(
        `INSERT INTO users (email, name) VALUES ($1, 'E2E') RETURNING id`,
        [`${randomUUID()}@example.com`],
      )
    )[0].id;

  const hold = async (tierId: string, quantity = 1, userId?: string) => {
    const owner = userId ?? (await createUser());

    const { reservation } = await service.createHold(owner, randomUUID(), {
      ticketTierId: tierId,
      quantity,
    });

    return { id: reservation.id, userId: owner };
  };

  const makeDue = (...ids: string[]) =>
    db.query(
      `UPDATE reservations SET expires_at = now() - interval '1 second' WHERE id = ANY($1)`,
      [ids],
    );

  const expire = async (...ids: string[]) => {
    await makeDue(...ids);
    await service.expireDue();
  };

  const rowOf = async (id: string) =>
    (
      await db.query<{ status: string; paymentId: string | null }[]>(
        'SELECT status, payment_id AS "paymentId" FROM reservations WHERE id = $1',
        [id],
      )
    )[0];

  const availableOf = async (tierId: string) =>
    (
      await db.query<{ available: number }[]>(
        'SELECT available FROM ticket_tiers WHERE id = $1',
        [tierId],
      )
    )[0].available;

  const expectReconciled = async (tierId: string) => {
    const [row] = await db.query<{ available: number; expected: number }[]>(
      `SELECT t.available,
              (t.total_quantity - COALESCE(SUM(r.quantity)
                 FILTER (WHERE r.status IN ('pending', 'paid')), 0))::int AS expected
         FROM ticket_tiers t
         LEFT JOIN reservations r ON r.ticket_tier_id = t.id
        WHERE t.id = $1
        GROUP BY t.id`,
      [tierId],
    );

    expect(row.available).toBe(row.expected);
  };

  const webhook = (
    reservationId: string,
    options: { paymentId?: string; secret?: string; age?: number } = {},
  ) => {
    const body = JSON.stringify({
      paymentId: options.paymentId ?? randomUUID(),
      reservationId,
      method: 'pix',
    });

    const timestamp = String(
      Math.floor(Date.now() / 1000) - (options.age ?? 0),
    );

    return request(origin)
      .post('/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-payment-timestamp', timestamp)
      .set(
        'x-payment-signature',
        signPayment(
          options.secret ?? process.env.PAYMENT_WEBHOOK_SECRET!,
          timestamp,
          body,
        ),
      )
      .send(body);
  };

  describe('expiry', () => {
    it('releases only due holds, exactly once even with concurrent sweeps', async () => {
      const tierId = await createTier(10);
      const due = await hold(tierId, 2);
      const fresh = await hold(tierId, 3);

      await makeDue(due.id);

      await Promise.all(Array.from({ length: 5 }, () => service.expireDue()));

      expect((await rowOf(due.id)).status).toBe('expired');
      expect((await rowOf(fresh.id)).status).toBe('pending');
      expect(await availableOf(tierId)).toBe(7);
      await expectReconciled(tierId);
    });
  });

  describe('payment webhook', () => {
    it('marks a pending hold paid without touching stock', async () => {
      const tierId = await createTier(10);
      const { id } = await hold(tierId, 2);

      const res = await webhook(id).expect(200);

      expect(res.body).toEqual({ reservationId: id, status: 'paid' });
      expect(await availableOf(tierId)).toBe(8);
    });

    it('accepts a hold past its expiry that was not swept yet', async () => {
      const tierId = await createTier(10);
      const { id } = await hold(tierId);

      await makeDue(id);

      const res = await webhook(id).expect(200);

      expect(res.body.status).toBe('paid');
      await expectReconciled(tierId);
    });

    it('keeps the first payment id on redelivery and on a second charge', async () => {
      const { id } = await hold(await createTier(10));

      await webhook(id, { paymentId: 'first' }).expect(200);

      await webhook(id, { paymentId: 'first' }).expect(200);
      const res = await webhook(id, { paymentId: 'second' }).expect(200);

      expect(res.body.status).toBe('paid');
      expect(await rowOf(id)).toEqual({ status: 'paid', paymentId: 'first' });
    });

    it('rejects a wrong secret, an old timestamp and missing headers', async () => {
      const { id } = await hold(await createTier(10));

      for (const res of [
        await webhook(id, { secret: 'y'.repeat(32) }).expect(401),
        await webhook(id, { age: 600 }).expect(401),
        await request(origin).post('/payments/webhook').send({}).expect(401),
      ]) {
        expect(res.body.code).toBe('WEBHOOK_SIGNATURE_INVALID');
      }

      expect((await rowOf(id)).status).toBe('pending');
    });

    it('answers RESERVATION_NOT_FOUND for an unknown reservation', async () => {
      const res = await webhook(randomUUID()).expect(404);

      expect(res.body.code).toBe('RESERVATION_NOT_FOUND');
    });

    it('re-acquires stock for a late payment, once even if delivered concurrently', async () => {
      const tierId = await createTier(10);
      const { id } = await hold(tierId, 2);

      await expire(id);

      await Promise.all(
        Array.from({ length: 5 }, () => service.settlePayment(id, 'late')),
      );

      expect((await rowOf(id)).status).toBe('paid');
      expect(await availableOf(tierId)).toBe(8);
      await expectReconciled(tierId);
    });

    it('requires a refund for a late payment when the tier sold out', async () => {
      const tierId = await createTier(1);
      const late = await hold(tierId);

      await expire(late.id);
      await hold(tierId);

      const res = await webhook(late.id).expect(200);

      expect(res.body.status).toBe('refund_required');
      await expectReconciled(tierId);
    });

    it('requires a refund for a late payment past the user limit', async () => {
      const tierId = await createTier(20);
      const late = await hold(tierId, 4);

      await expire(late.id);
      await hold(tierId, 4, late.userId);

      const res = await webhook(late.id).expect(200);

      expect(res.body.status).toBe('refund_required');
      expect(await availableOf(tierId)).toBe(16);
      await expectReconciled(tierId);
    });

    it('requires a refund for a payment after cancel', async () => {
      const tierId = await createTier(10);
      const { id, userId } = await hold(tierId);

      await service.cancel(userId, id);

      const res = await webhook(id, { paymentId: 'after-cancel' }).expect(200);

      expect(res.body.status).toBe('refund_required');
      expect((await rowOf(id)).paymentId).toBe('after-cancel');
      expect(await availableOf(tierId)).toBe(10);
    });
  });

  describe('cancel', () => {
    const signUp = async () => {
      const res = await request(origin)
        .post('/auth/sign-up')
        .set('Origin', origin)
        .send({
          email: `${randomUUID()}@example.com`,
          password: 'senha-bem-longa-1',
          name: 'E2E',
        })
        .expect(201);

      const cookie = (
        res.headers['set-cookie'] as unknown as string[]
      )[0].split(';')[0];

      return { cookie, userId: (res.body as { id: string }).id };
    };

    const cancel = (id: string, cookie: string) =>
      request(origin)
        .post(`/reservations/${id}/cancel`)
        .set('Origin', origin)
        .set('Cookie', cookie);

    it('returns the stock once, hides it from others and refuses a paid one', async () => {
      const owner = await signUp();
      const stranger = await signUp();
      const tierId = await createTier(10);
      const { id } = await hold(tierId, 2, owner.userId);

      const hidden = await cancel(id, stranger.cookie).expect(404);

      expect(hidden.body.code).toBe('RESERVATION_NOT_FOUND');

      const first = await cancel(id, owner.cookie).expect(200);

      await cancel(id, owner.cookie).expect(200);
      expect(first.body.status).toBe('cancelled');
      expect(await availableOf(tierId)).toBe(10);

      const paid = await hold(tierId, 1, owner.userId);

      await webhook(paid.id).expect(200);
      const refused = await cancel(paid.id, owner.cookie).expect(409);

      expect(refused.body.code).toBe('INVALID_RESERVATION_STATE');
      await expectReconciled(tierId);
    });

    it('rejects an id that is not a UUID', async () => {
      const { cookie } = await signUp();
      const res = await cancel('abc', cookie).expect(400);

      expect(res.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('races', () => {
    it('has one winner between payment and sweep', async () => {
      const tierId = await createTier(100);

      const holds = await Promise.all(
        Array.from({ length: 30 }, () => hold(tierId)),
      );

      await makeDue(...holds.map((h) => h.id));

      await Promise.all([
        ...holds.map((h) => service.settlePayment(h.id, randomUUID())),
        ...Array.from({ length: 10 }, () => service.expireDue(5)),
      ]);

      for (const { id } of holds) {
        expect((await rowOf(id)).status).toBe('paid');
      }

      expect(await availableOf(tierId)).toBe(70);
      await expectReconciled(tierId);
    });

    it('keeps the user limit when a late payment races a new hold', async () => {
      const tierId = await createTier(100);

      const late = await Promise.all(
        Array.from({ length: 15 }, () => hold(tierId, 4)),
      );

      await expire(...late.map((h) => h.id));

      await Promise.allSettled(
        late.flatMap((h) => [
          hold(tierId, 4, h.userId),
          service.settlePayment(h.id, randomUUID()),
        ]),
      );

      const over = await db.query<unknown[]>(
        `SELECT user_id FROM reservations
          WHERE ticket_tier_id = $1 AND status IN ('pending', 'paid')
          GROUP BY user_id HAVING SUM(quantity) > 6`,
        [tierId],
      );

      expect(over).toEqual([]);
      await expectReconciled(tierId);
    });

    it('stays reconciled when cancel, payment and sweep collide', async () => {
      const tierId = await createTier(100);

      const holds = await Promise.all(
        Array.from({ length: 20 }, () => hold(tierId)),
      );

      await makeDue(...holds.map((h) => h.id));

      const results = await Promise.allSettled([
        ...holds.map((h) => service.cancel(h.userId, h.id)),
        ...holds.map((h) => service.settlePayment(h.id, randomUUID())),
        service.expireDue(),
      ]);

      for (const result of results) {
        if (result.status === 'rejected') {
          expect(result.reason).toMatchObject({
            code: 'INVALID_RESERVATION_STATE',
          });
        }
      }

      for (const { id } of holds) {
        expect(['paid', 'refund_required']).toContain((await rowOf(id)).status);
      }

      await expectReconciled(tierId);
    });
  });
});
