---
id: ET-1
title: 'Phase 2: schema for the write path'
status: Done
assignee:
  - '@vinicius'
created_date: '2026-10-28T22:02:00Z'
updated_date: '2026-12-08T20:03:00Z'
labels:
  - phase-2
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/context/learning-path.md
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The database itself must refuse every state the reservation model forbids, so an application bug cannot corrupt data. Source of truth is the ADR; the task list mirrors Phase 2 of the learning path.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Phase 2 schema is in place: the database refuses the states the v5 reservation model forbids. Status enum has refund_required; idempotency key is unique per user (UQ_reservations_user_idempotency_key); CHECK quantity BETWEEN 1 AND 6; per-user limit query decided as a join to ticket_tiers with no denormalization and no new index (EXPLAIN ANALYZE ~1 ms). Each constraint has an integration test checked by mutation; migration run/revert/generate verified (ET-1.8). Committed in 157b0cc. Follow-up: ET-1.5 (optional expires_at/paid_at CHECKs) is deferred to Phase 5 and stays open; the integration test of the per-user limit moves to Phase 3 (ET-2).
<!-- SECTION:FINAL_SUMMARY:END -->
