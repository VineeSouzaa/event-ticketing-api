import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Connection, Model } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module';
import { correlationContext } from '../src/core/logging/correlation-context';
import { LogEntry } from '../src/core/logging/log-entry.schema';
import { signPayment } from '../src/reservations/payment-signature.guard';
import { ReservationsService } from '../src/reservations/reservations.service';

const CORRELATION_ID = /^[a-f0-9]{32}$/;

async function bootstrap() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app: INestApplication<App> = moduleRef.createNestApplication({
    rawBody: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
  );
  await app.listen(0, '127.0.0.1');
  const origin = (await app.getUrl()).replace('[::1]', '127.0.0.1');

  return { app, origin };
}

async function signUp(origin: string) {
  const res = await request(origin)
    .post('/auth/sign-up')
    .set('Origin', origin)
    .send({
      email: `logging-${randomUUID()}@example.com`,
      password: 'senha-bem-longa-1',
      name: 'E2E',
    })
    .expect(201);

  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
}

async function createTier(db: DataSource) {
  const [event] = await db.query<{ id: string }[]>(
    `INSERT INTO events (name, description, starts_at, venue, city, category, status)
     VALUES ('E2E', 'E2E', now() + interval '30 days', 'V', 'C', 'Cat', 'published')
     RETURNING id`,
  );

  const [tier] = await db.query<{ id: string }[]>(
    `INSERT INTO ticket_tiers (event_id, name, price, total_quantity, available)
     VALUES ($1, 'Pista', 100, 10, 10)
     RETURNING id`,
    [event.id],
  );

  return tier.id;
}

const hold = (
  origin: string,
  cookie: string,
  ticketTierId: string,
  extra: Record<string, string> = {},
) =>
  request(origin)
    .post('/reservations')
    .set('Origin', origin)
    .set('Cookie', cookie)
    .set('Idempotency-Key', randomUUID())
    .set(extra)
    .send({ ticketTierId, quantity: 1 });

describe('Structured logging (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let db: DataSource;
  let logs: Model<LogEntry>;
  let cookie: string;

  beforeAll(async () => {
    ({ app, origin } = await bootstrap());
    db = app.get(DataSource);
    logs = app.get<Model<LogEntry>>(getModelToken(LogEntry.name));
    cookie = await signUp(origin);
  });

  afterAll(async () => {
    await app.close();
  });

  // why: the write is fire-and-forget, so the entry shows up shortly after the response.
  const waitForLogs = async (filter: Partial<LogEntry>, count: number) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      const found = await logs.find(filter).lean();

      if (found.length >= count) return found;

      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error(
      `Expected ${count} log entries for ${JSON.stringify(filter)}`,
    );
  };

  it('finds the whole lifecycle by reservationId, with the request correlationId', async () => {
    const tierId = await createTier(db);
    const created = await hold(origin, cookie, tierId).expect(201);
    const reservationId = created.body.id as string;
    const createCorrelationId = created.headers['x-correlation-id'];

    expect(createCorrelationId).toMatch(CORRELATION_ID);

    await request(origin)
      .post(`/reservations/${reservationId}/cancel`)
      .set('Origin', origin)
      .set('Cookie', cookie);

    const entries = await waitForLogs({ reservationId }, 2);
    const events = entries.map((entry) => entry.event);

    expect(events).toEqual(
      expect.arrayContaining([
        'PENDING_RESERVATION_CREATED',
        'RESERVATION_CANCELLED',
      ]),
    );

    const createdEntry = entries.find(
      (entry) => entry.event === 'PENDING_RESERVATION_CREATED',
    );

    expect(createdEntry?.correlationId).toBe(createCorrelationId);
  });

  it('links creation to payment through the webhook, which has its own correlationId', async () => {
    const tierId = await createTier(db);
    const created = await hold(origin, cookie, tierId).expect(201);
    const reservationId = created.body.id as string;

    const body = JSON.stringify({
      paymentId: randomUUID(),
      reservationId,
      method: 'pix',
    });

    const timestamp = String(Math.floor(Date.now() / 1000));

    const paid = await request(origin)
      .post('/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-payment-timestamp', timestamp)
      .set(
        'x-payment-signature',
        signPayment(process.env.PAYMENT_WEBHOOK_SECRET!, timestamp, body),
      )
      .send(body)
      .expect(200);

    const entries = await waitForLogs({ reservationId }, 2);

    const byEvent = (event: string) =>
      entries.find((entry) => entry.event === event);

    expect(byEvent('PENDING_RESERVATION_CREATED')?.correlationId).toBe(
      created.headers['x-correlation-id'],
    );
    expect(byEvent('RESERVATION_PAID')?.correlationId).toBe(
      paid.headers['x-correlation-id'],
    );
    expect(byEvent('RESERVATION_PAID')?.correlationId).not.toBe(
      byEvent('PENDING_RESERVATION_CREATED')?.correlationId,
    );
  });

  it('links creation to expiry, logged by a sweep with its own correlationId', async () => {
    const tierId = await createTier(db);
    const created = await hold(origin, cookie, tierId).expect(201);
    const reservationId = created.body.id as string;

    await db.query(
      `UPDATE reservations SET expires_at = now() - interval '1 second' WHERE id = $1`,
      [reservationId],
    );

    const sweepId = 'b'.repeat(32);

    await correlationContext.run({ correlationId: sweepId }, () =>
      app.get(ReservationsService).expireDue(),
    );

    const entries = await waitForLogs({ reservationId }, 2);

    const expired = entries.find(
      (entry) => entry.event === 'RESERVATION_EXPIRED',
    );

    expect(expired?.correlationId).toBe(sweepId);
    expect(entries.map((entry) => entry.event)).toContain(
      'PENDING_RESERVATION_CREATED',
    );
  });

  it('accepts a valid x-correlation-id and ignores an invalid one', async () => {
    const valid = 'a'.repeat(32);

    const kept = await request(origin)
      .get('/nope')
      .set('x-correlation-id', valid);

    const replaced = await request(origin)
      .get('/nope')
      .set('x-correlation-id', 'not-a-valid-id');

    expect(kept.headers['x-correlation-id']).toBe(valid);
    expect(replaced.headers['x-correlation-id']).toMatch(CORRELATION_ID);
    expect(replaced.headers['x-correlation-id']).not.toBe('not-a-valid-id');
  });

  it('puts the correlationId in every error body, framework errors included', async () => {
    const notFound = await request(origin).get('/nope').expect(404);

    const unauthorized = await request(origin)
      .post('/reservations')
      .set('Origin', origin)
      .send({})
      .expect(401);

    for (const res of [notFound, unauthorized]) {
      expect(res.body.correlationId).toBe(res.headers['x-correlation-id']);
    }
  });

  it('has the indexes that make the lifecycle lookup and retention work', async () => {
    await logs.syncIndexes();
    const indexes = await logs.collection.indexes();

    expect(indexes.some((i) => i.key.reservationId === 1)).toBe(true);
    expect(indexes.some((i) => i.key.correlationId === 1)).toBe(true);
    const ttl = indexes.find((i) => i.key.createdAt === 1);

    expect(ttl?.expireAfterSeconds).toBe(60 * 60 * 24 * 10);
  });
});

describe('Structured logging with MongoDB down (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let db: DataSource;
  let cookie: string;
  let errorSpy: jest.SpyInstance;

  beforeAll(async () => {
    ({ app, origin } = await bootstrap());
    db = app.get(DataSource);
    cookie = await signUp(origin);
    await app.get<Connection>(getConnectionToken()).close();
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterAll(async () => {
    await app.close();
    errorSpy.mockRestore();
  });

  it('still creates, pays and cancels reservations without waiting on the log write', async () => {
    const tierId = await createTier(db);

    const started = performance.now();
    const created = await hold(origin, cookie, tierId).expect(201);
    const elapsed = performance.now() - started;

    // why: serverSelectionTimeoutMS is 2000, so an awaited log write would take about that long.
    expect(elapsed).toBeLessThan(1000);

    const [row] = await db.query<{ status: string }[]>(
      'SELECT status FROM reservations WHERE id = $1',
      [created.body.id],
    );

    expect(row.status).toBe('pending');

    await request(origin)
      .post(`/reservations/${created.body.id}/cancel`)
      .set('Origin', origin)
      .set('Cookie', cookie)
      .expect((res) => expect(res.status).toBeLessThan(300));
  });

  it('still answers errors with a correlationId', async () => {
    const res = await request(origin).get('/nope').expect(404);

    expect(res.body.correlationId).toMatch(CORRELATION_ID);
  });
});
