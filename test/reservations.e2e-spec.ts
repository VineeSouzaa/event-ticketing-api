import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { AppModule } from './../src/app.module';

describe('Reservations (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let cookie: string;
  let db: DataSource;

  const post = () =>
    request(origin).post('/reservations').set('Origin', origin);

  const validBody = { ticketTierId: randomUUID(), quantity: 2 };

  const signUp = async () => {
    const res = await request(origin)
      .post('/auth/sign-up')
      .set('Origin', origin)
      .send({
        email: `reservations-${randomUUID()}@example.com`,
        password: 'senha-bem-longa-1',
        name: 'E2E',
      })
      .expect(201);

    return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.listen(0, '127.0.0.1');
    origin = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    db = app.get(DataSource);

    cookie = await signUp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires a session', () => {
    return post()
      .set('Idempotency-Key', randomUUID())
      .send(validBody)
      .expect(401);
  });

  it('requires the Idempotency-Key header', async () => {
    const res = await post().set('Cookie', cookie).send(validBody).expect(400);

    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('rejects a blank Idempotency-Key', async () => {
    const res = await post()
      .set('Cookie', cookie)
      .set('Idempotency-Key', '   ')
      .send(validBody)
      .expect(400);

    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('rejects an Idempotency-Key longer than 128 characters', async () => {
    const res = await post()
      .set('Cookie', cookie)
      .set('Idempotency-Key', 'k'.repeat(129))
      .send(validBody)
      .expect(400);

    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it.each([0, 7, 1.5])('rejects quantity %p', (quantity) => {
    return post()
      .set('Cookie', cookie)
      .set('Idempotency-Key', randomUUID())
      .send({ ...validBody, quantity })
      .expect(400);
  });

  it('rejects a ticketTierId that is not a UUID', () => {
    return post()
      .set('Cookie', cookie)
      .set('Idempotency-Key', randomUUID())
      .send({ ...validBody, ticketTierId: 'abc' })
      .expect(400);
  });

  it('documents 201, 200 and 422 for POST /reservations', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );

    expect(
      Object.keys(document.paths['/reservations'].post!.responses),
    ).toEqual(expect.arrayContaining(['200', '201', '422']));
  });

  describe('holds', () => {
    const createTier = async (available: number) => {
      const [event] = await db.query<{ id: string }[]>(
        `INSERT INTO events (name, description, starts_at, venue, city, category, status)
         VALUES ('E2E', 'E2E', now() + interval '30 days', 'V', 'C', 'Cat', 'published')
         RETURNING id`,
      );

      const [tier] = await db.query<{ id: string }[]>(
        `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
         VALUES ($1, 'Pista', 100, $2, $2)
         RETURNING id`,
        [event.id, available],
      );

      return { eventId: event.id, tierId: tier.id };
    };

    const availableOf = async (tierId: string) =>
      (
        await db.query<{ available: number }[]>(
          'SELECT available FROM ticket_tiers WHERE id = $1',
          [tierId],
        )
      )[0].available;

    const hold = (ticketTierId: string, quantity: number) =>
      post()
        .set('Cookie', cookie)
        .set('Idempotency-Key', randomUUID())
        .send({ ticketTierId, quantity });

    it('creates a pending hold that expires in 10 minutes and decrements the tier', async () => {
      const { tierId } = await createTier(10);
      const before = Date.now();

      const res = await hold(tierId, 2).expect(201);

      expect(res.body).toMatchObject({
        ticketTierId: tierId,
        quantity: 2,
        status: 'pending',
      });
      const expiresAt = new Date(res.body.expiresAt).getTime();

      expect(expiresAt - before).toBeGreaterThanOrEqual(10 * 60 * 1000 - 1000);
      expect(expiresAt - before).toBeLessThanOrEqual(10 * 60 * 1000 + 5000);
      expect(await availableOf(tierId)).toBe(8);
    });

    it('answers TICKET_TIER_NOT_FOUND for an unknown tier', async () => {
      const res = await hold(randomUUID(), 1).expect(404);

      expect(res.body.code).toBe('TICKET_TIER_NOT_FOUND');
    });

    it('answers SOLD_OUT and keeps no reservation when the tier lacks stock', async () => {
      const { tierId } = await createTier(1);

      const res = await hold(tierId, 2).expect(409);

      expect(res.body.code).toBe('SOLD_OUT');
      expect(await availableOf(tierId)).toBe(1);

      const [{ count }] = await db.query<{ count: number }[]>(
        'SELECT count(*)::int AS count FROM reservations WHERE ticket_tier_id = $1',
        [tierId],
      );

      expect(count).toBe(0);
    });

    it('answers USER_EVENT_LIMIT_EXCEEDED past 6 tickets per event, even across tiers', async () => {
      const { eventId, tierId } = await createTier(20);

      const [otherTier] = await db.query<{ id: string }[]>(
        `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
         VALUES ($1, 'VIP', 300, 20, 20)
         RETURNING id`,
        [eventId],
      );

      await hold(tierId, 4).expect(201);
      const res = await hold(otherTier.id, 3).expect(409);

      expect(res.body.code).toBe('USER_EVENT_LIMIT_EXCEEDED');
      expect(await availableOf(otherTier.id)).toBe(20);
      await hold(otherTier.id, 2).expect(201);
    });

    describe('idempotency', () => {
      const send = (
        key: string,
        ticketTierId: string,
        quantity: number,
        session = cookie,
      ) =>
        post()
          .set('Cookie', session)
          .set('Idempotency-Key', key)
          .send({ ticketTierId, quantity });

      const countOf = async (tierId: string) =>
        (
          await db.query<{ count: number }[]>(
            'SELECT count(*)::int AS count FROM reservations WHERE ticket_tier_id = $1',
            [tierId],
          )
        )[0].count;

      it('answers 200 with the original and does not decrement again', async () => {
        const { tierId } = await createTier(10);
        const key = randomUUID();

        const first = await send(key, tierId, 2).expect(201);
        const replay = await send(key, tierId, 2).expect(200);

        expect(replay.body).toEqual(first.body);
        expect(await countOf(tierId)).toBe(1);
        expect(await availableOf(tierId)).toBe(8);
      });

      it('treats an uppercase tier UUID as the same body', async () => {
        const { tierId } = await createTier(10);
        const key = randomUUID();

        const first = await send(key, tierId, 1).expect(201);
        const replay = await send(key, tierId.toUpperCase(), 1).expect(200);

        expect(replay.body.id).toBe(first.body.id);
      });

      it('answers 422 for the same key with another quantity or tier', async () => {
        const { tierId } = await createTier(10);
        const { tierId: otherTierId } = await createTier(10);
        const key = randomUUID();

        await send(key, tierId, 2).expect(201);

        for (const res of [
          await send(key, tierId, 3).expect(422),
          await send(key, otherTierId, 2).expect(422),
        ]) {
          expect(res.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
        }

        expect(await availableOf(tierId)).toBe(8);
        expect(await availableOf(otherTierId)).toBe(10);
        expect(await countOf(otherTierId)).toBe(0);
      });

      it('replays when the tier is sold out', async () => {
        const { tierId } = await createTier(2);
        const key = randomUUID();
        const first = await send(key, tierId, 2).expect(201);

        const replay = await send(key, tierId, 2).expect(200);

        expect(replay.body.id).toBe(first.body.id);
      });

      it('replays when the user is at the 6-ticket limit', async () => {
        const { tierId } = await createTier(10);
        const key = randomUUID();
        const first = await send(key, tierId, 4).expect(201);

        await send(randomUUID(), tierId, 2).expect(201);

        const replay = await send(key, tierId, 4).expect(200);

        expect(replay.body.id).toBe(first.body.id);
      });

      it('replays a reservation that is no longer pending with its current status', async () => {
        const { tierId } = await createTier(10);
        const key = randomUUID();
        const first = await send(key, tierId, 1).expect(201);

        await db.query(
          `UPDATE reservations SET status = 'expired' WHERE id = $1`,
          [first.body.id],
        );

        const replay = await send(key, tierId, 1).expect(200);

        expect(replay.body).toMatchObject({
          id: first.body.id,
          status: 'expired',
        });
        expect(await countOf(tierId)).toBe(1);
      });

      it('keeps the keys of two users independent', async () => {
        const { tierId } = await createTier(10);
        const key = randomUUID();
        const otherCookie = await signUp();

        const mine = await send(key, tierId, 1).expect(201);
        const theirs = await send(key, tierId, 1, otherCookie).expect(201);

        expect(theirs.body.id).not.toBe(mine.body.id);
        expect(await availableOf(tierId)).toBe(8);
      });

      it('does not store a failed attempt under the key', async () => {
        const { tierId } = await createTier(1);
        const key = randomUUID();

        await send(key, tierId, 2).expect(409);
        await db.query(
          'UPDATE ticket_tiers SET available = 2, total_quantity = 2 WHERE id = $1',
          [tierId],
        );

        await send(key, tierId, 2).expect(201);
      });
    });
  });
});
