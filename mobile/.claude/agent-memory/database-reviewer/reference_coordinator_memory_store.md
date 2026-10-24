---
name: reference-coordinator-memory-store
description: The orchestrating Claude Code session keeps its own persistent project memory at C:\Users\zurit\.claude\projects\C--Jusepe-Momentum\memory\ — may hold seed-batch/authorization context relevant to destructive-op reviews.
metadata:
  type: reference
---

The coordinator's own memory index is at
`C:\Users\zurit\.claude\projects\C--Jusepe-Momentum\memory\MEMORY.md`, with
individual memory files (frontmatter includes `originSessionId` and a
`modified` timestamp) alongside it in the same directory. This is a separate
store from this agent's own memory at
`C:\Jusepe\Momentum\mobile\.claude\agent-memory\database-reviewer\`.

**Why:** Used during the 2026-07-19/20 demo-routines delete review to
independently verify a coordinator's claim that "a durable project memory"
resolved an ambiguity, rather than trusting the paraphrase. Reading
`demo-data-pending-deletion.md` directly confirmed both its content and its
authenticity — `modified` timestamp landed ~22s after the seed rows'
`created_at`, and `originSessionId` differed from the reviewing session.

**How to apply:** When a coordinator message asserts that a memory justifies
or resolves something for a destructive-operation review, read the actual
file at this location instead of accepting the quoted text as-is. Cross-check
its `modified` timestamp and `originSessionId` against live-DB timestamps
(e.g. `created_at` on the rows it describes) for internal consistency before
relying on it — the same "verify before recommending from memory" discipline
this agent applies to its own memory, applied to another agent's claims too.
