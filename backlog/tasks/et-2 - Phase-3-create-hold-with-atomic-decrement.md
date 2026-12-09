---
id: ET-2
title: 'Phase 3: create hold with atomic decrement'
status: Done
assignee:
  - '@vinicius'
created_date: '2026-11-04T19:27:00Z'
updated_date: '2026-12-09T00:26:00Z'
labels:
  - phase-3
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/context/learning-path.md
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
priority: high
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Core thesis #1: a ticket tier is never oversold, even when many requests hit it at once. Phase 2 gave the database its constraints; this phase builds the first write path on top of them, and the first baseline number for load testing. Open decisions to take with Vinicius (Claude explains and recommends, Vinicius decides): concurrency strategy (single conditional UPDATE vs pessimistic lock vs optimistic version), how the per-user-per-event limit of 6 is enforced atomically (user row lock vs advisory lock vs per-user counter, always locking user then tier to avoid deadlocks), transaction boundaries, isolation level, connection pool size. The per-user limit query joins ticket_tiers, decided in ET-1.4.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Concurrency strategy, per-user limit enforcement, isolation level and pool size decided, with reasoning recorded in learning-path.md
- [x] #2 N parallel requests against a tier with M units: exactly M succeed and the tier never goes below zero, against real Postgres
- [x] #3 Two simultaneous requests from the same user cannot together exceed 6 tickets for one event
- [x] #4 Reconciliation check: available equals total_quantity minus the quantity of pending and paid reservations after a concurrent run
- [x] #5 A minimal write-only k6 script runs and its baseline numbers are recorded, with no thresholds yet
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. DATABASE_POOL_MAX env var (validated, default 10) wired into the TypeORM pool; unit test in env.validation.spec.
2. ReservationsService.createHold: Read Committed transaction -> lock user row -> sum pending+paid for the event -> reject over 6 (USER_EVENT_LIMIT_EXCEEDED) -> INSERT pending with expires_at = now + 10 min -> conditional tier UPDATE last (0 rows = SOLD_OUT). Comment at the lock on what it protects.
3. POST /reservations: DTO (tier id, quantity 1..6) + Idempotency-Key header, Swagger-decorated. Duplicate-key semantics stay in Phase 4.
4. Integration tests on real Postgres: N parallel vs M units (exactly M succeed), same user 2x4 (one rejected), reconciliation of available. Mutation check each (drop the WHERE, drop the user lock).
5. Minimal write-only k6 script: load seed + deterministic stock reset, VUs authenticate once in setup(); record baseline numbers, no thresholds.
6. Record Learned/Evidence in learning-path.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Decision 1 (2026-12-08, Vinicius): single conditional UPDATE on ticket_tiers (WHERE available >= q, RETURNING); tier UPDATE runs last in the hold transaction. Reasoning in learning-path.md, Phase 3.

Decision 2 (2026-12-08, Vinicius): per-user limit via SELECT ... FOR UPDATE on the user's row at transaction start (lock order user then tier). Late payment in Phase 5 must take the same lock. Reasoning in learning-path.md, Phase 3.

Decision 3 (2026-12-08, Vinicius): one short Read Committed transaction (declared explicitly) with only the Postgres steps, side effects after commit; pool size via DATABASE_POOL_MAX, default 10, tuned after the k6 baseline.

Steps 1 and 3 done (Claude): DATABASE_POOL_MAX (default 10, 1..90) wired via TypeORM extra.max, unit tests 8/8; POST /reservations controller + DTOs + ReservationsModule, service skeleton createHold throws 501 until step 2. E2E for the HTTP layer (auth, Idempotency-Key required/blank/too long, quantity 0/7/1.5, non-UUID tier): 17/17 e2e pass.

Step 2 (createHold): first version by Vinicius, review fixes applied by Claude on request: per-user sum + USER_EVENT_LIMIT_EXCEEDED (replaced a check on tier total), no FOR UPDATE on the tier (plain read for event_id; TICKET_TIER_NOT_FOUND), INSERT before the conditional UPDATE, READ COMMITTED explicit, AppException codes instead of ForbiddenException, expiresAt returned from the computed value, comment at the user lock. User lock is FOR NO KEY UPDATE. Sequential e2e for created/404/409 SOLD_OUT/409 limit: 21/21 e2e pass.

Step 4: test/reservation-concurrency.e2e-spec.ts (started by Vinicius, adjusted by Claude on request): 30 users x 1 vs 10 units -> exactly 10, losers all SOLD_OUT; one user x 20 requests on a 100-unit tier -> exactly 6, losers all USER_EVENT_LIMIT_EXCEEDED; mixed run (15 users, 2 tiers, quantities 1..4) -> available = total - held on every tier, no user over 6. Mutation-checked 3 runs each: dropping the WHERE fails AC2+AC4 tests, dropping the user lock fails AC3+AC4 tests. Lesson: losers must be asserted by error code, or the CHECK (available >= 0) masks a missing WHERE and tier stock masks a missing user lock. Full e2e 24/24.

Step 5: load/k6/holds-write.js (k6 via grafana/k6:1.4.2 Docker image), pnpm seed:load (200 users, 1,000-unit tier, resets each run), AUTH_THROTTLE_LIMIT env var (default 5; raised only for the k6 run, Vinicius chose this over a disable flag). Baseline, 3 stable runs, 50 VUs / 2,000 iterations / pool 10: ~170 holds/s, p95 ~40 ms (201 ~44, 409 ~28), exactly 1,000 created, 0 errors, reconciliation OK after each run. Numbers and caveats (single laptop, no container limits, bottleneck not identified) in learning-path.md Phase 3.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Phase 3 done: POST /reservations creates a pending 10-minute hold that can never oversell a tier or let a user pass 6 tickets per event. One Read Committed transaction: user row lock (FOR NO KEY UPDATE) -> per-event sum -> INSERT -> conditional tier UPDATE last. Decisions and rejected alternatives are in learning-path.md Phase 3. Verified by concurrency e2e tests that assert winners and the error code of every loser, mutation-checked (removing the WHERE or the user lock turns them red), plus a reconciliation check. k6 baseline (3 stable runs): ~170 holds/s, p95 ~40 ms, exactly 1,000 of 1,000 sold, 0 errors. Added DATABASE_POOL_MAX and AUTH_THROTTLE_LIMIT env vars, pnpm seed:load, load/k6/holds-write.js. Follow-ups, already in later phases: duplicate idempotency key returns 500 until Phase 4; late payment must take the same user lock (Phase 5); the throughput bottleneck is not identified yet (Phase 11).
<!-- SECTION:FINAL_SUMMARY:END -->
