---
id: ET-1.5
title: 'Optional CHECKs: pending has expires_at, paid has paid_at'
status: To Do
assignee:
  - '@vinicius'
created_date: '2026-10-28T22:02:00Z'
updated_date: '2026-10-28T22:41:00Z'
labels:
  - phase-5
dependencies: []
references:
  - >-
    /home/viniciussouza/Projects/AI/ai-solution-analysis/projects/personal/event-ticketing/decisions/v5-reservation-model.md
parent_task_id: ET-1
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Optional hardening, owner's call. Consider which transitions each CHECK would block, especially a late payment.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Deferred to Phase 5 (2026-10-28, Vinicius): optional, and there is no state machine yet to protect. Revisit with the pending/paid/refund_required transitions; decide then whether refund_required also needs paid_at.
<!-- SECTION:NOTES:END -->
