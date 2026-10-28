---
id: ET-1.3
title: CHECK reservation quantity between 1 and 6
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
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR v5 caps a reservation at 6 tickets; the database enforces it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 0 and 7 rejected
- [ ] #2 1 and 6 accepted
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
CHECK added in entity and migration; integration test covers 0, 1, 6 and 7.
<!-- SECTION:FINAL_SUMMARY:END -->
