# Phase 0 - Domain model + impossible-state examples

Status: done
Date: 2026-06-01

## Goal (from plan)

Before any UI: write the domain model on paper. Enumerate states, sub-states, transitions,
role permissions, time concerns. Write down 10 impossible states a careless model would allow.
End state: `notes/claim-model.md` with all states, transitions, and impossible-state examples
enumerated.

## What the agent drafted

`notes/claim-model.md`:
- Primary status state machine: states + full event/transition graph.
- Five parallel sub-state axes (documents, payment, fraud_check, user_edit, network).
- Role permission matrix (claims_handler vs reviewer vs system/time).
- Time-bound rule (90-day inactivity auto-archive).
- Impossible states: 3 seeded from the plan, **7 left open as a user-led exercise** with
  category hints (learning-mode: user leads the judgment calls).

## Open questions for the review step

- Is `needs_info` a primary status or a flag on `triage`/`under_review`? (Drafted as primary.)
- Does `reopened` re-enter at `triage` or `under_review`? (Drafted: configurable, default triage.)
- Should `submitted` auto-advance to `triage`, or is triage a manual intake action? (Drafted: manual.)
- Who owns the `paid` transition — a payment webhook (system) or a human action?

## Update (2026-06-01)

- §1 enriched with `group` (pre-submission / processing / decision / end) + `who holds it` columns.
- §6 complete: 3 seeded + **7 user-diagnosed** impossible states, tagged by discipline
  (type / guard-invariant / derived rule). The `submitted` + `network = offline` candidate was
  rejected (a legal state; the real concern is an async transition → Phase F).

## Review decisions (2026-06-01) — Phase 0 closed

- `needs_info` = standalone primary status (not a flag).
- `reopened` re-enters at `under_review`.
- `MARK_PAID` is fired by a payment webhook (system).
- Authorization = **ABAC** (permissions + attributes); roles are permission bundles. §4 rewritten.
- (`submitted → triage` stays manual — not raised; default stands.)

## Next

Phase A — naive `useState` + one async transition. Resolve the app-folder convention first
(`hidden/agent-context.md`: subfolder vs the plan's `src/` sketch).
