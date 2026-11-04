---
id: ET-1.7
title: Mutation check on the per-user unique constraint
status: Done
assignee:
  - '@claude'
created_date: '2026-10-28T22:02:00Z'
updated_date: '2026-11-04T19:18:00Z'
labels:
  - phase-2
  - tests
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
parent_task_id: ET-1
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Each integration test must fail for the right reason: break the constraint on purpose and see the test go red.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Breaking the (user_id, idempotency_key) unique constraint turns its integration test red
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scope reduced (2026-10-28): mutation check on the per-user unique constraint only, as a one-off to learn the technique. Not required to close Phase 2.

Run 2026-11-04. Baseline green. Mutation 1 (constraint not created): test red, 'Received promise resolved instead of rejected' on the duplicate insert for the same user. Mutation 2 (UNIQUE (idempotency_key) global): test red, the other user's insert 'Received promise rejected instead of resolved' with duplicate key on UQ_reservations_user_idempotency_key. Migration restored with git checkout after each run; working tree clean for it. The CHECK quantity and enum tests were not mutation-checked (scope reduced on 2026-10-28).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Mutation-checked the per-user unique constraint test: it fails for the right reason both when the constraint is missing and when it is global instead of per user. Migration restored afterwards. Other Phase 2 constraints were out of scope (reduced 2026-10-28).
<!-- SECTION:FINAL_SUMMARY:END -->
