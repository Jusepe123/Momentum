---
name: project-momentum-demo-data-scope
description: Momentum's full demo-seed-batch definition (sessions + routines) and how each part is identified for deletion — routines' v1 ambiguity is now resolved.
metadata:
  type: project
---

Momentum demo seed batch (created 2026-07-19, single user
`7506e5ba-8e66-4d67-b258-03b7c1f302ee`) has two independently-identified parts:

- `sessions` (+ cascading `strength_sets`/`cardio_details`, both `ON DELETE
  CASCADE`): tagged `notes like '[demo]%'`. Purged 2026-07-19/20 — 54/234/25
  rows, verified exact match, 0 residue after.
- `routines` (+ cascading `routine_sets`, `ON DELETE CASCADE`): has **no
  tagging column**, but the exact seed batch was named in the coordinator's
  own memory (see [[reference-coordinator-memory-store]]) as
  `Demo — Push Day` / `Demo — Legs Day` (`name like 'Demo — %'`, em dash
  U+2014). Purged via explicit primary key instead of the LIKE pattern
  (immune to encoding drift) — verified live to match the exact same 2 rows
  as the LIKE pattern, 0 disagreement, and the table held only those 2 rows
  total so no third row could exist to miss.

`public.exercises` rows with `user_id IS NULL` are always the app's shipped
global catalogue (seeded once in migration 0001), never part of a user's demo
batch — protect unconditionally. Structurally unreachable by either cascade
above (`routine_sets.exercise_id` / `strength_sets.exercise_id` point *at*
exercises; nothing cascades back up to the referenced parent).

**Why:** In v1 of this cleanup, routines were flagged ambiguous/out-of-scope
because they're structurally indistinguishable from real user data by schema
alone (no tag column). That was resolved in v2 not by inspecting the schema
differently, but by finding a coordinator memory written ~22s after the
routines' `created_at`, in a separate closed session — i.e. a contemporaneous
record of exactly what was seeded, not an inference from the schema.

**How to apply:** If a future demo-cleanup request involves another untagged
table, don't stop at "ambiguous, ask the user" — first check
[[reference-coordinator-memory-store]] for a seed-batch record naming exact
IDs/names. Only treat it as genuinely unresolvable if no such record exists.
