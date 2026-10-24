---
name: tooling-list-tables-row-estimates
description: Supabase MCP list_tables "rows" field is a stale planner estimate, not an exact count — always confirm with SELECT count(*) before relying on it in a review of a destructive operation.
metadata:
  type: project
---

`mcp__supabase__list_tables` reports a `rows` value per table that comes from
Postgres' internal statistics (reltuples-style estimate), not a live
`COUNT(*)`. It can be materially wrong even for tiny, static tables — observed
`public.exercises` reported as `rows: 0` via `list_tables` when the true count
(via `SELECT count(*)`) was 10.

**Why:** Caught during a destructive-delete review for Momentum (2026-07-19).
Trusting the estimate would have meant reviewing a delete's blast radius
against wrong baseline numbers. The mismatched table wasn't even the one
being deleted, which is how it slipped in unnoticed at first.

**How to apply:** For any review involving a destructive statement (DELETE/
TRUNCATE/DROP) or where exact row counts matter for correctness, always
cross-check `list_tables` counts with a real `SELECT count(*) FROM ...` (or a
`UNION ALL` batch across the relevant tables) before citing counts as
evidence. Don't cite `list_tables` row counts alone as verification in a
review's findings.
