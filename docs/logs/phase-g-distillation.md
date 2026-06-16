# Phase G - Distillation / capstone

Status: DONE (2026-06-15) - capstone and reference artifacts consolidated; project complete.
Started: 2026-06-15

## Goal (from plan)

Turn the code-backed lessons from Phases A-F into durable reference material. Phase G is not a
"find more bugs" phase; it is the synthesis step. The goal is to make the project useful after
the runnable app is archived:

- name the different kinds of state;
- explain how the A-E escalation ladder evolved;
- record when each mechanism pays off;
- document which concerns must stay separate;
- preserve the invariant-ownership lesson from Phase F.

## Capstone: state kinds synthesis

`notes/state-kinds-synthesis.md` is the start-here document.

Filled sections:

- state taxonomy: backbone, parallel sub-states, form/draft state, request lifecycle,
  server/canonical snapshot, transport/concurrency metadata, auth/session, authorization,
  derived/presentation;
- A-E evolution: `useState` -> `useReducer` -> manual transition table -> discriminated
  unions -> XState;
- decision tree: when each rung pays off, including the honest XState tipping point;
- what-not-to-mix: smells and fixes for layer confusion;
- protecting the invariant: which invariant belongs to which mechanism.

The important final framing:

```text
types kill the shape
machine governs order
guards govern value/authority
versioning governs staleness
server owns domain truth
client owns UI/session consistency
```

## Reference artifacts finished / tightened

`notes/xstate-when-not-to.md`

- Converted from seed notes into the finished negative-space artifact.
- Main conclusion: XState is a wash or heavier for one backbone at pure legality; it earns
  its cost with parallel regions, cross-region guards, visualization/simulation, and graph
  path generation.
- Captures Phase E4's concrete limits: long `after` delays overflow / do not survive restarts,
  and `after` is state-scoped rather than whole-entity-scoped.
- Captures Phase F's boundary: retry, idempotency, auth, concurrency, and ingestion boundaries
  live around the machine, not inside it.

`notes/state-modeling-patterns.md`

- Promoted from seed to reference.
- Added the implicit-phase-in-nullable-fields smell from the real-world review workflow
  discussion.
- Added conditional / progressive requiredness: a field optional early but required from a
  later phase onward is not "just nullable"; it is a conditional invariant with three layers:
  variant/CHECK constraint, transition guard, derived "required now" rule.
- Pruned completed TODOs and left only non-blocking future repro ideas.

`claims/examples/review-workflow-phases.ts`

- Added a runnable TS example for turning a loose nullable DTO into an explicit phase union.
- Shows a parse boundary, progressively required fields, exhaustive action derivation, and a
  derived `requiredToAdvance` rule.

`notes/angular-vs-react-state.md`

- Expanded into an operational Angular cross-stack reference: NgRx, NGXS, ComponentStore,
  services, signals, forms, XState, global state ownership, and the action/event vs setter
  boundary.

## Decisions / conclusions banked

- Global state is not bad because it is globally readable; it is dangerous when mutable state
  has no clear owner for invariant-preserving transitions.
- `dispatch` is necessary but not sufficient for message passing. A `setX` action over a
  domain invariant is a remote setter; a semantic event lets the owner decide.
- `setX` is still fine for trivial UI state with no invariant to protect. Semantic events are
  valuable in proportion to the invariant they protect.
- Client-side XState protects UI/session consistency, not server truth. Server and DB remain
  the final authorities for domain and integrity invariants.
- Angular services/signals are often the right owner for feature-local state; NgRx/NGXS are not
  the default just because a state is "feature state".
- Global/shared is a scope decision, not a separate kind of state: first identify the fact's
  owner and lifetime, then pick component/form/service/store/actor.

## Post-review cleanup (2026-06-16)

GPT Pro review found the docs coherent and self-contained. Applied the concrete cleanup items:

- `notes/claim-model.md`: removed the stale claim that Section 5 becomes long XState delayed
  transitions; the model now states that `EXPIRE` is a normal system event fired by an external
  clock/checker.
- `notes/state-modeling-patterns.md`: promoted the Phase G placeholder heading to the final
  "Decision tree - escalation ladder" title.
- `notes/async-bug-catalog.md`: added cross-links back to the capstone taxonomy for auth/session
  and transport/concurrency metadata.

## Verification

At the close of the distillation work:

- `pnpm test:unit` in `claims/` -> 83 tests passed.
- `pnpm build` in `claims/` -> production build and TypeScript passed.
- `pnpm test:e2e` printed all 11 Playwright tests as `ok`, but the command timed out before a
  clean process exit, likely around the Playwright-managed `pnpm dev` webServer lifecycle on
  Windows. Treat assertions as passed and the command lifecycle as a follow-up hygiene issue.

## Phase G complete

The project now has its intended long-term outputs:

- code-backed examples;
- test-backed async katas;
- primary catalogs;
- a capstone synthesis;
- a cross-stack Angular translation note.

No further learning phase is planned. Future work is cleanup / publishing / optional repro
expansion, not core project progress.
