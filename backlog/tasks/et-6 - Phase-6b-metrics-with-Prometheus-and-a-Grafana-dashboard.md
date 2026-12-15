---
id: ET-6
title: 'Phase 6b: metrics with Prometheus and a Grafana dashboard'
status: In Progress
assignee:
  - '@vinicius'
created_date: '2026-12-14T20:12:00Z'
updated_date: '2026-12-14T21:01:00Z'
labels:
  - phase-6
dependencies: []
priority: high
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Metrics for the API, pulled by Prometheus from /metrics, with one Grafana dashboard checked into the repo. Phase 7a reuses this dashboard as the 'before' for the cache comparison. Telemetry must never affect a reservation (ADR v4). Open decisions, taken with Vinicius one at a time: which metrics, labels and cardinality, histogram buckets, scrape setup in compose.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Decisions are recorded with reasoning in learning-path.md Phase 6b
- [ ] #2 GET /metrics exposes RED per route, reservations by outcome, DB pool usage and event-loop lag
- [ ] #3 No metric label can hold an unbounded value (no user, reservation or raw-path ids)
- [ ] #4 Prometheus and Grafana run from docker-compose, with the dashboard in the repo
- [ ] #5 The dashboard shows live numbers during a k6 run
- [ ] #6 With the metrics endpoint failing, reservations are unaffected
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. (Vinicius) core/metrics: prom-client, one registry, collectDefaultMetrics (event-loop lag), GET /metrics, MetricsModule exported.
2. (Vinicius) HTTP duration histogram with the Decision 3 buckets; labels method, route template (one fixed value when no route matches) and status class. Per-route rate and errors come from its count.
3. (Vinicius) reservations_total{outcome} incremented after the transaction commits, next to the log calls in ReservationsService; gauge of pending holds whose collect() failing must not break /metrics.
4. (Vinicius) Postgres pool gauges (total, idle, waiting) and log_write_failures_total in the LogWriterService catch.
5. Prometheus and Grafana in docker-compose, prometheus.yml scrape config, provisioned datasource and one dashboard JSON checked in.
6. Tests: /metrics exposes the expected names; no label ever carries an id or a raw path; a failing metric never fails a reservation.
7. Run k6, confirm the dashboard moves, record Implementation/Learned/Evidence. Claude reviews each step.
<!-- SECTION:PLAN:END -->
