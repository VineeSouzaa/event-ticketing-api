---
id: ET-1.7
title: Mutation check on every Phase 2 constraint
status: To Do
assignee:
  - '@vinicius'
created_date: '2026-10-28T22:02:00Z'
updated_date: '2026-10-28T22:41:00Z'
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
- [ ] #1 Dropping each constraint turns its test red
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Scope reduced (2026-10-28): mutation check on the per-user unique constraint only, as a one-off to learn the technique. Not required to close Phase 2.
<!-- SECTION:NOTES:END -->
