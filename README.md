# event-ticketing-api

A ticket reservation backend built to answer one question properly: **what happens when 10,000
people try to buy the last tickets at the same time?**

NestJS · PostgreSQL · TypeORM · MongoDB · Redis · Jest · Testcontainers · k6

> Work in progress, built in phases. The [status table](#status) says what exists today and what
> is only planned. The web client lives in a separate repository, `event-ticketing-web` (Next.js).

## The problem

An event sells a limited number of tickets per tier ("47 VIP left"). When sales open, thousands of
requests compete for the same numbers, and the system has to deal with:

- **Overselling:** two requests read "1 left" and both buy it.
- **Duplicates:** a double click or a network retry creates a second hold.
- **Abandoned checkouts:** stock stays locked by people who never pay.
- **Late payments:** money arrives after the hold is gone.
- **Read pressure:** everyone refreshing "how many are left" hits the same rows.

## The goal

| Requirement | Expected result |
|---|---|
| Never oversell, never exceed 6 tickets per user per event | Holds under concurrent load, proven by tests |
| A retry is safe | Same request, same reservation, one decrement |
| No stock lost to abandoned checkouts | Unpaid holds return to sale |
| Money is never silently lost | A payment that cannot get a ticket is stored as `refund_required` |
| Availability reads stay fast under load | Measured before and after caching |

## How it is solved

### Two concerns, deliberately kept apart

**Correctness belongs to PostgreSQL.** Stock is taken with one conditional update, so check and
write are a single step:

```sql
UPDATE ticket_tiers SET available = available - $q
 WHERE id = $1 AND available >= $q
```

**Read performance belongs to Redis** (planned): a read-through cache in front of availability.
Redis is never the source of truth for counts.

### Reservation lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: hold (10 min)
    pending --> paid: payment webhook
    pending --> expired: expiry sweep
    pending --> cancelled: user cancels
    expired --> paid: late payment, stock and limit available
    expired --> refund_required: late payment, otherwise
    cancelled --> refund_required: payment after cancel
```

### Decisions and their reasons

| Decision | Why | Rejected |
|---|---|---|
| Conditional `UPDATE` for stock | No read-then-write race, short row lock | `SELECT ... FOR UPDATE` (lock held across round trips), optimistic version (retry storm on a hot row) |
| Lock the user row for the 6-ticket limit | The rule spans many rows, so there is no single row to update | `SERIALIZABLE`, advisory locks, a per-user counter |
| Idempotency key scoped per user | A retry returns the original reservation (`200`, first call is `201`) | A global key (users could collide) |
| Expiry as a database sweep with `SKIP LOCKED` | Survives restarts and works with several instances | Delayed-job queue (dual write), in-process timers |
| Status decides payment vs expiry, not the clock | Both sides require `pending`, so exactly one wins | Checking `expires_at` at payment time |
| HMAC-signed webhook, idempotent by payment id | Tells a redelivery from a second charge | Static token, deduplication by status only |
| REST with OpenAPI as the contract | The web client is generated from it | GraphQL, tRPC |

### Architecture

Vertical slices over a shared core. Each feature owns its controller, service, DTOs and tests.
Dependencies go one way, `slice -> core`: slices never import each other, which rules out circular
dependencies. No hexagonal or DDD ceremony, on purpose.

```
src/
  core/          shared: entities, config, database, errors, logging
  auth/          cookie sessions
  events/        catalog, cursor pagination
  reservations/  hold, cancel, payment webhook, expiry sweep
```

## Results so far

**Correctness** is tested against a real PostgreSQL, not mocks: more buyers than stock, one user
firing parallel requests, the same idempotency key sent concurrently, and payment racing expiry.
Each protection was removed on purpose to confirm that a test fails without it.

**Load baseline** (k6, write-only, 50 virtual users, 2,000 holds against one tier of 1,000 units):
about **170 requests/s**, **p95 around 40 ms**, no errors and no overselling. These come from a
single laptop running the API, the database and k6 together, with no cache, so they are a starting
point for comparison and not a capacity claim.

## Status

| Area | State |
|---|---|
| Events API, session auth | Done |
| Atomic hold and per-user limit | Done |
| Idempotent creation | Done |
| Payment webhook, cancel, expiry | Done |
| Structured logs and correlation ID (MongoDB) | In progress |
| Metrics, traces, health checks (Prometheus, OpenTelemetry, Grafana) | Planned |
| Availability endpoint and Redis cache | Planned |
| Real-time updates (Redis Pub/Sub and WebSocket) | Planned |
| Rate limiting and API hardening | Planned (sign-in is already limited) |
| Load test design and tuning | Planned |

Out of scope for v1: seat maps, refunds and cancelling paid reservations, managed APM services.

## Running locally

Requires Node 26, pnpm and Docker.

```bash
pnpm install
cp .env.example .env
docker compose up -d
pnpm migration:run
pnpm seed
pnpm start:dev
```

The API listens on `http://localhost:3000`, with the OpenAPI UI at `/docs`. The seed creates a
local test user, `test@example.com` / `password1234`.

## Tests

```bash
pnpm test              # unit
pnpm test:integration  # schema constraints, real PostgreSQL
pnpm test:e2e          # HTTP and concurrency
```

The last two start throwaway containers with Testcontainers, so they need Docker but never touch
the development databases. Load tests are described in [`load/README.md`](load/README.md).
