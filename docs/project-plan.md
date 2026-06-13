# React State Complexity Gym — practice-react-state-complexity

> Committed, canonical project plan (the root `../project-react-state.md` is now just a
> compatibility pointer to this file). Folds in decisions as they are made. Sister projects:
> `practice-react-performance` (render cost) and `practice-react-ui-systems` (interaction
> correctness). This is the third axis: **state modeling** — what states are possible, who owns
> transitions, and how async chaos is contained.

---

## Tagline & Framing

**Three orthogonal axes of frontend quality:**

```text
Project 1 (practice-react-performance):  "How much render work am I doing?"        -> performance cost
Project 2 (practice-react-ui-systems):   "Does the UI behave correctly under pressure?" -> interaction correctness
Project 3 (this plan):                   "What states are possible, who owns
                                          transitions, how is async chaos contained?"   -> state modeling
```

**Anti-goal:** this is not a state-management library tour. The point is not to learn XState,
Redux, Zustand, or NgRx. The point is to develop the judgment of *when* a tool is warranted and
*what shape* of state problem each tool answers.

---

## Domain: Insurance Claim Review Console

Tickets are too simple to teach state modeling (one status, no parallel sub-states). An
insurance claim has a real backbone status machine plus several parallel sub-states, which is
what *forces* the lessons. The full domain map is `notes/claim-model.md`; in brief:

```text
primary status:  draft -> submitted -> triage -> needs_info -> under_review
                       -> approved -> paid -> closed
                       -> rejected -> closed
                       -> reopened (from closed)

parallel sub-states: documents · payment · fraud_check · user_edit · network
```

Impossible states (e.g. `approved` with no `approvedAt`, `paid` while `draft`) are the central
problem this project teaches how to make unrepresentable.

---

## Core Philosophy: Types vs Runtime

The unifying question: *which nonsensical states can I kill with the type model, and which need
runtime transition management?* Two complementary disciplines:

- **Types (compile-time):** discriminated unions + exhaustive matching make impossible states
  unrepresentable.
- **Runtime (transitions):** which state may follow which, under which guards, is a runtime
  concern — manual transition table, then XState.

```typescript
// Bad: every field optional, 2^N invalid combinations representable
type Claim = {
  status?: 'draft' | 'submitted' | 'approved' | 'rejected';
  approvedAt?: Date;
  approvedBy?: UserId;
  rejectionReason?: string;
};

// Good: each variant carries exactly its required data, impossible to construct invalid
type Claim =
  | { kind: 'draft' }
  | { kind: 'submitted'; submittedAt: Date }
  | { kind: 'approved'; approvedAt: Date; approvedBy: UserId; amount: Money }
  | { kind: 'rejected'; rejectedAt: Date; reason: string };
```

A third, separately-tracked layer surfaced during Phase 0 and lives in
`notes/state-modeling-patterns.md`: **derived rules** ("given the snapshot, what's visible /
required / readonly?"), distinct from transitions and from authorization.

---

## Learning Protocol: Drill Mode

This project is useful only if the user builds modeling/diagnostic intuition, not if the agent
silently completes the whole loop. The agent is a fast scaffold, test writer, and reviewer; the
user owns the judgment calls and the prevention rules.

Default kata workflow:

1. Agent prepares the broken exercise: repro page/route, failing test, MSW/mock setup, short symptom.
2. Agent stops before the fix.
3. The user explains the expected root cause, where to fix it, and what the test should prove.
4. The user attempts the fix, or gives a concrete fix direction for the agent to type.
5. Agent reviews, fills edge cases, runs verification, and cleans up only after the user-led step.
6. The user writes the `Prevention` line in the relevant artifact in their own words.

The same spirit applies upstream of katas: for modeling decisions (impossible states, transition
rules, guards) the agent scaffolds structure and the user leads the judgment. Exceptions for
boring scaffolding, dependency setup, mechanical refactors, and explicit user requests.

---

## Stack Decisions

```text
Next.js current stable / 16+ (App Router) + React 19 + TypeScript (strict)
tsconfig: strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes
pnpm@11.3.0 via Corepack, matching the sister projects
Discriminated unions + exhaustive switch (no library needed through Phase D)
XState v5 (when manual transition tables become painful) + Stately Studio (visualization)
react-hook-form + Zod (form state integration)
TanStack Query (strictly to contrast server state vs domain workflow state)
Playwright (async chaos scenario testing)
MSW (network failure simulation, reused approach from the UI project)
```

**SQLite + Drizzle + Auth.js:** same data-layer pattern as the prior projects, but with a fresh
insurance-claim schema. Tooling reused; schema is new.

---

## Explicit Rejections

- **XState (or any state-machine library) from day 1 — rejected.** The Phase A–D ramp (naive
  `useState` -> `useReducer` -> manual transition table -> discriminated unions) is the
  felt-pain that makes XState's value visible. Starting with it teaches the library, not the problem.
- **Redux / Zustand / Jotai — rejected.** Those solve "where does shared state live?", not "what
  shape can state take?". Different orthogonal problem.
- **NgRx comparison as a phase — rejected.** The transferable mental model belongs in
  `notes/angular-vs-react-state.md` as reference, not as a project phase.
- **"Make it FP-pure" detour — rejected.** This is about *operational* state thinking — what runs
  at runtime, what fails in production — not a TypeScript FP showcase.
- **Single global bug catalog — rejected.** State problems split cleanly into four focused
  artifacts (see below); mashing them into one makes them harder to reuse.

---

## TanStack Query & MSW Boundary Rules

**TanStack Query** is included *only* to clarify the boundary between **server state** (fetched
records, cache freshness, refetch, retries) and **domain workflow state** (which transitions are
allowed, which variants are possible, what guards apply). Do not let it become the project's
state model: it can deliver fresh server data, but it cannot answer whether `APPROVE` is legal
from `triage` or whether `approved` requires `approvedAt`.

**MSW boundary rule:** every async-chaos scenario must cross a client-visible request boundary
MSW can intercept. If a feature mutates directly through a Server Component or direct DB call,
MSW cannot simulate the behaviors this project studies. First scenarios:

- approve request takes 2 seconds
- approve succeeds locally but server later rejects (another reviewer changed the claim)
- payment webhook arrives before the claim is approved
- session expires mid-transition
- reconnect returns a newer server version than the dirty local draft
- retry succeeds after a timeout without double-firing the transition

---

## Decisions locked in Phase 0 (2026-06-01)

The Phase 0 review settled the open modeling questions (recorded in `notes/claim-model.md`):

- `needs_info` is a **standalone primary status** (not a flag).
- `reopened` re-enters at **`under_review`**.
- `MARK_PAID` is fired by a **payment webhook (system)**.
- Authorization is **ABAC** — guards check a *permission* (`claim:approve`) plus claim/actor
  attributes (`approvalLimit`, `region`, `fraud_check`, `actor ≠ claimant`). Roles are permission
  bundles; the guard never checks a role name.
- App folder convention: the Next.js app lives in a domain subfolder **`claims/`** (matching the
  sister projects' `tickets/`), not at the repo root — superseding the source brief's `src/`
  sketch. Confirm at Phase A start.

---

## Project Shape

```text
practice-react-state-complexity/
  README.md
  AGENTS.md
  docs/
    project-plan.md                <- this file (committed plan)
    work-log.md                    <- phase journal index
    logs/
  notes/
    claim-model.md                 <- Phase 0 domain map
    impossible-states-catalog.md   <- PRIMARY ARTIFACT 1
    state-modeling-patterns.md     <- PRIMARY ARTIFACT 2
    async-bug-catalog.md           <- PRIMARY ARTIFACT 3
    xstate-when-not-to.md          <- PRIMARY ARTIFACT 4
    angular-vs-react-state.md      <- cross-stack reference
  01-phase-0-model/                <- phase artifacts: notes, diagrams, traces
  claims/                          <- Next.js app folder; root stays free for docs/phase folders
    package.json
    next.config.ts
    tsconfig.json                  <- strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes
    drizzle.config.ts
    .env.example
    db/
      schema.ts
      seed.ts
      claims.db                    <- gitignored
    app/
      layout.tsx
      claims/
        page.tsx                   <- list view, primary statuses
        [id]/page.tsx              <- claim detail with parallel sub-states
        _components/
          ClaimList.tsx
          ClaimDetail.tsx
          StateMachineDebugPanel.tsx
          TransitionButtons.tsx
      gallery/                     <- isolated state-pattern showcases
        useState-vs-useReducer/
        impossible-states/
        transition-table/
        xstate-basic/
      login/page.tsx
    domain/
      claim.types.ts               <- discriminated unions
      claim.transitions.ts         <- transition rules (manual table -> XState)
      claim.guards.ts              <- predicates: canApprove, canReject (ABAC)
      claim.machine.ts             <- XState v5 machine (Phase E onwards)
    lib/
      mocks/                       <- MSW handlers, async chaos scenarios
        slow-approve.ts
        approve-then-server-rejects.ts
        concurrent-edit-conflict.ts
        payment-webhook-out-of-order.ts
        session-expires-mid-transition.ts
```

---

## Phase Plan

Each phase ends with a check-in before the next begins. No preemptive steps.

- **Phase 0 — Domain Model + Impossible-State Examples — DONE (2026-06-01).** `notes/claim-model.md`:
  states, transitions, parallel sub-states, ABAC authorization, time rules, and 10 impossible
  states (3 seeded + 7 user-diagnosed, spanning type / guard-invariant / derived rule).
- **Phase A — Naive `useState` + one async bug (~3-4 days).** Claim list + detail with a separate
  `useState` per concern; one async transition (approve) via a 2s MSW delay. Felt pain: double-click
  double-fires, stale closures, stuck `isLoading`, derived state drifting out of sync.
- **Phase B — `useReducer` + typed events (~3-4 days).** Replace ad-hoc updates with explicit
  events (`SUBMIT_REQUESTED`, `APPROVE_SUCCEEDED`, …) as a discriminated union; state becomes one
  object. The `switch` starts to feel like an implicit state machine.
- **Phase C — Manual transition table (~1 week) — the heart.** Encode the §2 `status × event` table
  by hand + guards (ABAC) + side effects. The "I'm hand-rolling a state machine" realization lands here.
- **Phase D — Discriminated unions (~1 week).** Make the §6 impossible states compile-time
  impossible; exhaustive `switch` with `never`. Parallel sub-states get their own unions.
- **Phase E — XState v5 + Stately Studio (~1 week).** Port the manual machine; compare. Parallel
  states, guards, actions vs effects, history states, spawned actors. Visualize and simulate.
- **Phase F — Async chaos (~1 week).** Stress the model with real async failures (double-click,
  timeout + retry, concurrent-edit reject, out-of-order webhook, session expiry, offline divergence,
  two-tab writes). Each = MSW handler + Playwright test + machine response. Catalogue in `async-bug-catalog.md`.
- **Phase G — Distillation (~3-5 days).** Refine the four artifact docs into publishable reference
  material. Not a "find more bugs" phase. **Centerpiece: the capstone synthesis
  `notes/state-kinds-synthesis.md`** (seeded 2026-06-13) — one "conclusion" doc tying it all
  together: the *kinds* of state, *how they evolve* (the A→E arc), *when each pays off*, and *which
  states to keep separate / never mix*. It is the "start here" overview that links down into the
  four deeper artifacts.

---

## Bug Catalog Discipline (continuous)

Same workflow as the UI project, distributed across four artifacts by topic. For every bug:

1. Minimal reproduction (a `/gallery` route or a Playwright test).
2. Failing test written *before* the fix.
3. Fix in domain code or machine.
4. Passing test.
5. Entry in the relevant artifact: symptom, root cause, fix pattern, prevention rule.

Each entry must pass the **transferability test**: useful to a developer hitting this bug in a
different project, without context from this codebase.

---

## Primary Artifacts (long-term value)

The code can be archived after the project; these reference docs outlive it:

| Artifact | Topic |
|---|---|
| `notes/impossible-states-catalog.md` | TypeScript patterns to make impossible states unrepresentable |
| `notes/state-modeling-patterns.md`   | decision tree: `useState` / `useReducer` / manual machine / XState |
| `notes/async-bug-catalog.md`         | race, retry, rollback, conflict, expiry patterns with repro tests |
| `notes/xstate-when-not-to.md`        | honest analysis of when XState is overkill (the negative space) |
| `notes/angular-vs-react-state.md`    | cross-stack reference (NgRx mental model translation) |

---

## Environment Requirements

- Windows + PowerShell
- Node.js 20 LTS+ or newer
- Corepack + `pnpm@11.3.0`
- Git
- Playwright Chromium browser install
- No Docker required
- Optional: Stately Studio account (free for personal use, web-based)

---

## First Steps In A New Chat

1. Open this doc and `notes/claim-model.md`.
2. Treat the Phase 0 decisions above as authoritative (ABAC, `needs_info` standalone, `reopened`
   -> `under_review`, `MARK_PAID` webhook, `claims/` app folder).
3. Confirm the stack and decisions still stand.
4. Follow Drill Mode for new katas: scaffold the broken exercise, then stop for user diagnosis.
5. Use this repository root as the project root and `claims/` as the app folder.
6. Start Phase A with `pnpm@11.3.0`. Decide fresh schema (recommended) vs any reuse before the DB step.
7. Each phase gets a check-in before continuing. No preemptive steps.

---

## Cross-References

- **`practice-react-performance`** — first project: React performance + RSC training.
- **`practice-react-ui-systems`** — second project: interaction correctness, focus, a11y, overlays.
- The trilogy is sequenced: perf -> UI -> state.
- Each artifact in `notes/` is intended to outlive the codebase as transferable reference material.
