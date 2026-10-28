---
id: ET-1.2
title: Scope idempotency key per user
status: Done
assignee:
  - '@vinicius'
created_date: '2026-10-28T22:02:00Z'
labels:
  - phase-2
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
parent_task_id: ET-1
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
A global unique key lets one user's key collide with another's; the ADR scopes it to (user_id, idempotency_key).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Same key twice for one user is rejected
- [ ] #2 Same key for another user is accepted
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
UQ_reservations_user_idempotency_key replaces the global unique; covered by integration test.
<!-- SECTION:FINAL_SUMMARY:END -->
