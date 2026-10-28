---
id: ET-1.1
title: Add refund_required to reservation status enum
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
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
ADR v5 adds refund_required for payments that arrive after the hold expired and the stock is gone.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Enum accepts refund_required
- [ ] #2 Entity enum order matches the migration
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enum value added in entity and migration; integration test asserts the full enum.
<!-- SECTION:FINAL_SUMMARY:END -->
