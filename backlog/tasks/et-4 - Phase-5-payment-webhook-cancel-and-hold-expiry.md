---
id: ET-4
title: 'Phase 5: payment webhook, cancel and hold expiry'
status: Done
assignee:
  - '@vinicius'
created_date: '2026-12-09T20:46:00Z'
updated_date: '2026-12-09T21:04:00Z'
labels:
  - phase-5
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/context/learning-path.md
priority: high
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Holds are created but never finish: nothing pays, cancels or expires them, so stock held by an abandoned checkout is lost forever. States, TTL, late payment and error codes are fixed in ADR v5. Open decisions, taken with Vinicius one at a time: expiry mechanism and its safety with several API instances, the guard between payment and expiry, webhook authenticity and idempotency, and whether a late payment is subject to the 6-per-user limit. Late payment adds to the user total again, so it must take the same user row lock as createHold.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Decisions are recorded with reasoning in learning-path.md Phase 5
- [x] #2 A pending hold past its expiry becomes expired and its quantity returns to the tier exactly once
- [x] #3 An approved payment webhook marks a pending reservation paid without changing stock; a duplicate webhook succeeds with no effect
- [x] #4 A webhook with an invalid signature is rejected with 401 WEBHOOK_SIGNATURE_INVALID
- [x] #5 A late payment becomes paid if stock can be re-acquired, otherwise refund_required
- [x] #6 A user can cancel their own pending reservation and the stock returns; cancelling any other state is rejected
- [x] #7 Payment racing expiry has exactly one winner and the counter stays reconciled; the test fails when the guard is removed
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Migration payment_id; env PAYMENT_WEBHOOK_SECRET and HOLD_SWEEP_INTERVAL_MS.
2. Service: settlePayment, cancel, expireDue. Scheduler, webhook controller with HMAC guard, cancel route.
3. e2e tests incl. races, mutation check; lint, tsc, all suites. ADR v6 written. No commit before review.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Webhook POST /payments/webhook (HMAC), POST /reservations/:id/cancel, 5s expiry sweep, payment_id migration. Verified: tsc, lint, build, unit 49, e2e 49, integration 7, migration run/revert/no drift. Mutation check: removing the payment status guard, the sweep row lock or the settlement user lock each turns tests red. Reviewed and approved by Vinicius.
<!-- SECTION:FINAL_SUMMARY:END -->
