# Work log - index

**Current state (2026-06-01):** **Phase 0 complete.** `notes/claim-model.md` is the finished
map: primary status machine (mermaid) with §1 `group` + `who holds it` columns, 5 parallel
sub-states, time-bound rules, ABAC authorization (§4), and **10 impossible states** (3 seeded
+ 7 user-diagnosed, spanning type / guard-invariant / derived rule; `submitted` + offline
correctly rejected as a Phase F async concern). **Review decisions (2026-06-01):** `needs_info`
= standalone status; `reopened` re-enters `under_review`; `MARK_PAID` = payment webhook;
authorization = **ABAC** (permissions + attributes, roles are bundles). Phase 0 committed to
`main` as `cc81ff4` (local only — not pushed). **Next (approved): start Phase A** — scaffold the
Next.js app in **`claims/`** (App Router, TS strict, `pnpm@11.3.0`), then build claim list +
detail with a separate naive `useState` per concern and one async transition (approve, 2s MSW
delay), intentionally fragile to provoke the first bugs (double-fire, stale closure, stuck
`isLoading`, drifting derived state).

Each entry points to a detail file under `logs/`. Index stays lightweight.

Status convention: `planned` -> `in progress` -> `done`.
After each commit, update the **Current state** line above + the relevant index row + write/append the matching `logs/<feature>.md`.

## Phase 0 - Domain Model + Impossible-State Examples

- [domain-model](logs/phase-0-domain-model.md) - **done** - 2026-06-01

## Reference artifact seeds (refined in Phase G)

- `notes/xstate-when-not-to.md` - **seed** - 2026-06-01 - store-vs-machine distinction +
  themes captured from a discussion of recent @DavidKPiano tweets (.can / schemas / agents /
  workflows-as-data / Gherkin=FSM). Now also notes event-level `.can()` vs field-level
  derived rules. Not the finished artifact.
- `notes/state-modeling-patterns.md` - **seed** - 2026-06-01 - state-machine ("what next?")
  vs derived-rules ("what's true now?") distinction, the transitions/authorization/derived/
  binding layering, escalation decision tree, testing-by-layer, and **"bounded by design =
  testable"** (transition table = test matrix; bounding the parallel-axis product). Not the
  finished artifact.
- `notes/claim-model.md` §4 - added the **roles vs permissions (ABAC)** open decision (settle
  at the Phase C/D check-in).
