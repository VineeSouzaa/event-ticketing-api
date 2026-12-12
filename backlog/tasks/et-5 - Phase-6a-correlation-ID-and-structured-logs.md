---
id: ET-5
title: 'Phase 6a: correlation ID and structured logs'
status: In Progress
assignee:
  - '@vinicius'
created_date: '2026-12-09T21:06:00Z'
updated_date: '2026-12-11T23:33:00Z'
labels:
  - phase-6
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v4-observability-scope.md
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/context/learning-path.md
priority: high
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A reservation's life spans separate processes of work (create request, payment webhook, expiry sweep) and today nothing links them: refund and second-charge cases only reach the Nest console. Logs go to MongoDB, which must never affect a reservation (ADR v4). Open decisions, taken with Vinicius one at a time: how one correlation ID spans the lifecycle, log schema, how writes avoid slowing requests and what happens when Mongo is down, and retention.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Decisions are recorded with reasoning in learning-path.md Phase 6a
- [ ] #2 The reservationId finds every log entry of a reservation, from creation to payment, cancel or expiry
- [ ] #3 Every error response carries the correlationId of its request
- [ ] #4 With MongoDB down or slow, reservations succeed with no added latency from logging
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. (Vinicius) log-entry schema: bufferCommands off, indexes on reservationId and correlationId, TTL on timestamp.
2. (Vinicius) log writer service, fire-and-forget (a failed write never reaches the caller), registered and exported by LoggingModule.
3. correlationId per request: middleware plus AsyncLocalStorage, a trace_id-shaped value (32 hex chars), an optional x-correlation-id header accepted only if it is valid, and the id added to every error body. The payment webhook and the expiry sweep each open their own context, because the provider cannot carry our header and the job has no request.
4. (Vinicius) log calls in ReservationsService, written after the transaction commits and carrying the reservationId; expireDue returns the expired ids so each one gets its own entry. Claude reviews each step.
5. Tests: persisted entry and indexes; reservation succeeds with Mongo down.
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: @vinicius
created: 2026-12-11T23:33:00Z

---

Decision change: dropped the correlation_id column on reservations (the lifecycle id).
Why: persisting trace context on a row is for async work that must continue the trace (an outbox); here the only reader would be the log itself. Real systems use a per-request trace id plus the business key on every log line, and external providers (payment webhook) never carry our header anyway. So the correlationId scopes one request and the reservationId, indexed in Mongo, links the whole lifecycle. No migration needed. AC #2 reworded to match. The CLAUDE.md line about an id generated at hold creation and propagated through the lifecycle needs a follow-up edit in the architecture decision notes.

---
<!-- COMMENTS:END -->
