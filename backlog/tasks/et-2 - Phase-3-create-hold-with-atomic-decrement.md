---
id: ET-2
title: 'Phase 3: create hold with atomic decrement'
status: To Do
assignee:
  - '@vinicius'
created_date: '2026-11-04T19:27:00Z'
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
- [ ] #1 Concurrency strategy, per-user limit enforcement, isolation level and pool size decided, with reasoning recorded in learning-path.md
- [ ] #2 N parallel requests against a tier with M units: exactly M succeed and the tier never goes below zero, against real Postgres
- [ ] #3 Two simultaneous requests from the same user cannot together exceed 6 tickets for one event
- [ ] #4 Reconciliation check: available equals total_quantity minus the quantity of pending and paid reservations after a concurrent run
- [ ] #5 A minimal write-only k6 script runs and its baseline numbers are recorded, with no thresholds yet
<!-- AC:END -->
