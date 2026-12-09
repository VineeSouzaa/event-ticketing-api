---
id: ET-3
title: 'Phase 4: idempotent hold creation'
status: Done
assignee:
  - '@vinicius'
created_date: '2026-12-09T00:28:00Z'
updated_date: '2026-12-09T20:45:00Z'
labels:
  - phase-4
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/context/learning-path.md
priority: high
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A client that retries POST /reservations (double click, timeout, network retry) must not get a second hold or a second decrement. Today a repeated Idempotency-Key reaches the UNIQUE (user_id, idempotency_key) constraint and surfaces as a 500, so a legitimate retry looks like a server failure. The semantics were decided in ADR v5 (Idempotency): per-user key, same key + same body returns the original reservation with 200, same key + different body is 422 IDEMPOTENCY_KEY_REUSED, failed attempts are not stored under the key, no extra "in progress" status.

Context the code does not show: ADR v5 assumed an in-flight duplicate would wait on the unique index. Since Phase 3, createHold takes the user row lock first, so a same-user duplicate already waits on that lock and, after the first commits, could find the original before doing anything else; the unique constraint would then be only a safety net. Whether to rely on that ordering is a Phase 4 decision to take with Vinicius (Claude explains and recommends, Vinicius decides), as are: what counts as the "same body", and what a replay returns when the original hold has since expired or been cancelled.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Decisions (dedupe point and its relation to the user lock, body comparison, replay of a non-pending reservation) are recorded with reasoning in learning-path.md Phase 4
- [x] #2 Same user, same key, same body: the original reservation is returned with 200, with no second reservation row and no second decrement
- [x] #3 Same user, same key, different tier or quantity: 422 IDEMPOTENCY_KEY_REUSED and no state change
- [x] #4 A replay returns the original even when the tier is now sold out or the user is now at the 6-ticket limit
- [x] #5 The same key fired concurrently by one user yields exactly one reservation and one decrement; every response refers to that reservation (one 201, the rest 200); the test fails when the dedupe is removed (mutation check)
- [x] #6 The same key used by two different users creates two independent reservations
- [x] #7 A failed attempt is not stored under the key: after a SOLD_OUT, a retry with the same key is evaluated again and can succeed once stock is back
- [x] #8 The OpenAPI spec documents 201 vs 200 and the 422 response for POST /reservations
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. createHold: after the user row lock, look up (userId, idempotencyKey); same body returns the original, different body throws IDEMPOTENCY_KEY_REUSED. Service returns { reservation, replayed }.
2. Controller: 201 on creation, 200 on replay; OpenAPI documents 200 and 422.
3. e2e tests for AC 2-8, including uppercase UUID and replay of a non-pending reservation.
4. Mutation check: remove the dedupe and see the tests fail; then lint, tsc and all suites.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
createHold looks up (user_id, idempotency_key) right after the user row lock: same body returns the original (200), different body is 422 IDEMPOTENCY_KEY_REUSED; first creation is 201. OpenAPI documents 200/201/422. Verified: tsc, lint, build, unit 48, e2e 34, integration 7. Mutation check: without the lookup 7 tests fail; without UUID lowercasing the uppercase test fails. Reviewed and approved by Vinicius.
<!-- SECTION:FINAL_SUMMARY:END -->
