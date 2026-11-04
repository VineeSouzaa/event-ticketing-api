---
id: ET-1.4
title: 'Decide per-user limit query: index and event_id denormalization'
status: Done
assignee:
  - '@vinicius'
created_date: '2026-10-28T22:02:00Z'
updated_date: '2026-11-04T19:13:00Z'
labels:
  - phase-2
  - decision
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
parent_task_id: ET-1
priority: high
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Design decision, written down in the learning path. Option A: denormalize event_id onto reservations plus an index on (user_id, event_id), cheap query but a redundant column to keep consistent. Option B: join ticket_tiers per request, simpler schema but one more join on the hot path. DECIDED: option B (see Implementation Notes).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Denormalize event_id or join ticket_tiers: decision and reasoning recorded in learning-path.md
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
DECISION (2026-10-28, Vinicius): option B, no event_id denormalization. The per-user limit joins reservations to ticket_tiers. Reasoning: no redundant column that must stay consistent with ticket_tiers.event_id, so no way for the two to drift. EVIDENCE: EXPLAIN ANALYZE with 201,601 reservations / 2,000 users / 200 events: planner uses a Bitmap Index Scan on UQ_reservations_user_idempotency_key (leading column user_id), ~100 rows per user, join to ticket_tiers, total ~1 ms. So no new index on reservations is needed; the unique constraint already serves it. OPEN: AC 1 (add an index) is moot for reservations; AC 3 (a test covering the choice) and writing the reasoning into learning-path.md are still pending.

AC dropped (2026-10-28): index on reservations (not needed, existing unique serves the query) and integration test of the choice (moves to Phase 3, where the per-user limit is implemented).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Decided option B: join ticket_tiers per request, no event_id denormalization, no new index. The existing unique constraint (leading user_id) serves the lookup; EXPLAIN ANALYZE at 201,601 reservations gave ~1 ms. Reasoning and evidence recorded in context/learning-path.md (Phase 2) with a progress-log row. The integration test of the choice moves to Phase 3 (per-user limit implementation).
<!-- SECTION:FINAL_SUMMARY:END -->
