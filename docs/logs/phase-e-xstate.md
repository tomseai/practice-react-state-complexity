# Phase E - XState v5

Status: DONE (2026-06-14) — E1–E6 complete (backbone, guards, parallel+cross-region, EXPIRE, graph, UI wiring). Phase E/F check-in next
Started: 2026-06-13

## Goal (from plan)

Port the hand-rolled machine (Phase C: `claim.transitions.ts` table + `claim.guards.ts`)
into XState v5 and **compare**. Parallel sub-states (§3), guards, actions vs effects,
history states, spawned actors. Visualize and simulate. The point is to feel *why* XState,
after the Phase C/D felt-pain — not to learn the library for its own sake.

Step ladder: E1 backbone (legality) · E2 guards + actions/effects · E3 parallel sub-states
(§3) · E4 history/temporal/spawned actors · E5 visualize + simulate (+ generate the matrix
from the graph) · E6 (optional) wire into the UI, compare to manual `canPerform`.

## Step E1 — Backbone machine, legality only (done, 2026-06-13)

`xstate@5.32.0` added to `claims` (pure JS, no build script → no `allowBuilds` change).

`domain/claim.machine.ts` (agent scaffolded `setup()` + the `{ type: ClaimEventType }` event
vocabulary reused from §2 + 3 worked states — `draft`/`submitted` single-exit, `triage`
fan-out; **user ported the remaining 7 states** from §2). XState v5 idiom: `setup({ types })`
then `createMachine({ initial, states })`; each state's `on` maps an event → a target state;
**an event absent from `on` is ignored** — XState's "illegality by absence", the same
principle as the table's missing cells. Legality only (no guards/actions/parallel yet),
mirroring how the table started authorization-agnostic.

User's 7 states reviewed cell-by-cell against §2: all correct (needs_info, under_review,
approved, paid, rejected, closed, reopened — including reopened → under_review and MARK_PAID
only on approved).

`domain/claim.machine.test.ts` — **faithful-port proof**: for every (status, event) cell,
the machine agrees with `TRANSITIONS` (legal cell → table's target; illegal cell → machine
stays put). The table already has its own independent §2 matrix test, so this asserts
machine === table, no drift. **48 unit tests total green** (45 → +3); `tsc` clean.

XState v5 API gotchas banked (testing transitions):
- `machine.transition(snapshot, event)` is LOW-LEVEL — it needs a third `actorScope` arg, so
  calling it directly throws/!type-checks. Test transitions via an actor instead.
- To test a transition from an arbitrary (non-initial) state: restore an actor from a
  resolved snapshot — `createActor(machine, { snapshot: machine.resolveState({ value }) })
  .start()`, `send(event)`, read `getSnapshot().value`, `stop()`.

### E1 comparison (the takeaway)

For *pure legality on a single backbone*, the XState machine and the hand-rolled table are
**equivalent — arguably a wash, even slightly heavier** (the table is ~20 lines of data +
two one-line helpers; the machine is comparable but pulls in a dependency). This is the
honest `xstate-when-not-to.md` point: XState does not pay for itself at this stage. Its value
shows up as the next layers stack — guards as first-class (E2), entry/exit actions & effects
(E2), and especially **parallel sub-states** (E3), which the hand-rolled approach can't model
cleanly (it would need a separate table per axis + manual coordination of the "three clocks"),
plus history, delayed/temporal transitions (§5 auto-archive), spawned actors, and free
visualization/simulation. The machine is also executable *as a runtime* (an actor with a live
snapshot) where the table needed helper calls.

Commit E1 = `11dfe2e`.

## Step E2 — Guards (full canPerform fidelity) (done, 2026-06-13)

Modelling fork (user, earlier): claim + actor live in the machine **`context`** (option A), so
guards read `context`. The machine STATE stays authoritative for the backbone status;
`context.claim.status` is data the guards don't read.

`domain/claim.machine.ts` — `setup({ types: { context, input }, guards })` registers the SAME pure
predicates from Phase C (`claim.guards.ts`) as named XState guards; `createMachine({ context:
({ input }) => input })` takes the claim+actor as input. Guard routing mirrors `canPerform` exactly:

- `APPROVE → canApprove`, `REJECT → canReject` (attribute-rich; agent wired APPROVE as the worked
  example, **user wired the four REJECT** transitions).
- The 7 actor-driven permission-only events (`SUBMIT`/`START_TRIAGE`/`REQUEST_INFO`/`PROVIDE_INFO`/
  `START_REVIEW`/`CLOSE`/`REOPEN`, 10 transitions) → one **shared `hasPermission` guard** that reads
  `event.type` and checks the §4 required permission (user opted for full fidelity).
- `MARK_PAID` → **NO guard**. It's a system/webhook event, not actor-driven;
  `hasPermission(actor,'MARK_PAID')` is always false, so guarding it would block the webhook
  forever. Authority for a system event lives at the ingestion boundary (who may POST it), not on an
  actor permission — a genuinely different authority model from actor events. Banked lesson.

`domain/claim.machine.test.ts` — the faithful-port (legality) test now runs under an all-guards-pass
context (a fully-permissioned, in-region, in-limit, fraud-cleared, non-self actor), so the pure
transition graph still verifies machine ≡ table. Added a guard-BLOCKING describe: no `claim:submit` →
SUBMIT no-ops; out-of-region / over-limit → APPROVE no-ops; no `claim:reject` → REJECT no-ops; and
MARK_PAID fires even for an actor with NO permissions (proving it's ungated). **53 unit green** (48 →
+5); `tsc` clean.

Commit E2 = `5675121`.

## Step E3a — Parallel sub-states (§3) (done, 2026-06-14)

Restructured `claim.machine.ts` from a flat backbone into `type: 'parallel'` with four regions:
`backbone` (the E1/E2 machine moved in unchanged — guards intact), `fraudCheck` (worked example),
plus `documents` and `payment` (**user modelled** from §3). The machine VALUE is now an object
`{ backbone, documents, payment, fraudCheck }`; an event is offered to every region and handled only
where a transition matches (event names are distinct per axis, so no collision). New `SubStateEventType`
(UPLOAD/VERIFY/REJECT_DOC/RE_UPLOAD · START_PAYMENT/PAYMENT_OK/PAYMENT_FAILED/RETRY · START_CHECK/
CLEARED/FLAGGED), unioned into `ClaimMachineEvent`.

Review caught a real bug in the user's regions: the "good" terminal nodes `verified` (documents) and
`paid` (payment) were targeted but **not defined**. `tsc` does NOT catch a dangling target, but XState
validates targets at machine-creation and **throws** (`Child state 'verified' does not exist on
'claim.documents'`) — which takes down the whole machine, hence every test in the file. Fixed by adding
`verified: {}` / `paid: {}` (same as fraud's `cleared`/`flagged`). Banked: in XState v5 a dangling
target is a creation-time runtime error, not a type error — region tests that actually reach each
terminal are what catch it.

Tests: faithful-port (legality + guards) updated to read `.value.backbone` and restore via
`resolveState({ value: { backbone: status } })` (omitted regions default to their initials). Added a
parallel-regions describe: each axis walks its full cycle independently, plus an orthogonality test —
`['SUBMIT','UPLOAD','START_CHECK']` lands `{ backbone:'submitted', documents:'uploaded',
fraudCheck:'running', payment:'not_started' }`, the "three clocks" running at once that the hand table
could not express. **57 unit green** (53 → +4); `tsc` clean.

Note still open (E3b): the axes now exist BOTH as regions AND as `context.claim` fields; guards still
read context. E3b makes the region authoritative via a cross-region guard.

Commit E3a = `8339f2a`.

## Step E3b — Cross-region guard (done, 2026-06-14)

The payoff of one parallel machine: a transition in one region depends on another region's state.
`canApprove` (Phase C) bundled five checks; the fraud one (`fraudCheck === 'cleared'`) was a sub-state
precondition, the rest are actor authority. Split in `claim.guards.ts`: `canApproveAuthority`
(permission + limit + region + non-self) + the existing `canApprove = canApproveAuthority && fraud
cleared`. **`canApprove` is unchanged for the UI** (`canPerform` still does the full check — the UI
has no machine region to read fraud from).

In the machine, the backbone `under_review.APPROVE` guard became
`and(['canApproveAuthority', stateIn({ fraudCheck: 'cleared' })])` — authority from `context`, fraud
from the **fraudCheck REGION**. The region is now authoritative for fraud; `context.claim.fraudCheck`
is no longer consulted on that path. (`import { and, stateIn } from 'xstate'`.)

Tests: the faithful-port `machineNext` now restores `fraudCheck: 'cleared'` so the legality graph still
fires. New E3b describe proves the region is authoritative: a `flagged` region blocks APPROVE *even
though* `context.claim` says cleared; `idle` blocks; `cleared` allows; and an end-to-end flow
(`idle → START_CHECK → CLEARED → APPROVE`) fires only after the fraud region reaches cleared by events.
**61 unit green** (57 → +4); `tsc` clean.

Commit E3b = `6a5562e`.

## Step E4 — Temporal auto-archive (§5): `after` explored, then corrected to an EXPIRE event (done, 2026-06-14)

**First attempt (per-status `after`)** — kept in the history because it produced the findings.
Option A (user's call): per-status `after` delayed transitions, worked on `draft` (an abandoned
draft auto-closes). Named delay `INACTIVITY_TIMEOUT` (= exported `INACTIVITY_MS`, 90 days);
`draft.after = { INACTIVITY_TIMEOUT: { target: 'closed' } }`. History states + invoked actors were
deliberately NOT forced: history doesn't map to a flat backbone (no nested compound state to
remember); the async request-as-actor belongs to E6 (UI wiring).

User chose (ii): the `draft` demo + the findings are enough — not fanned out to every non-terminal
state (the overflow finding below dominates the mechanical repetition anyway).

The real value of E4 = two honest XState feature limits (now in `xstate-when-not-to.md`, "Feature
limits found in practice"):
1. **`after` can't hold long delays.** 90 days > setTimeout's ~24.8-day (2^31-1 ms) cap → overflows,
   clamps to 1ms, fires almost immediately (Node: `TimeoutOverflowWarning … set to 1`). Long
   timeouts need a persisted deadline + a periodic checker, not in-process `after`.
2. **`after` is state-scoped, not whole-entity.** It resets only on backbone re-entry, so sub-state
   activity (a documents UPLOAD) does NOT keep the claim alive — diverges from §5's "any activity".
   Whole-entity inactivity needs a reset-on-every-event timer.

Tests (`claim.machine.test.ts`): an E4 describe driven by XState's **`SimulatedClock`** (no
`setTimeout`, so immune to the overflow) — auto-archives after the timeout, not before; leaving the
state cancels the timer; and the limitation test (UPLOAD during draft does not extend it). **65 unit
green** (61 → +4); `tsc` clean. Banked: test XState delays with `SimulatedClock` +
`clock.increment(ms)`, not real/fake `setTimeout`.

Commit (after-attempt) = `77723c2`.

**Correction — §5 as an EXPIRE system event (the right model).** User's insight: a state-machine
instance should not *drive* a 90-day delay at all — the actor doesn't live that long (restarts/
deploys), so it isn't a durable timer (the overflow is just the symptom). §5 itself says temporal
transitions are "system-owned … representable as a normal event, not a special case" — the same
category as `MARK_PAID` (webhook). So:

- Added `SystemEventType = 'EXPIRE'`; removed the `after`/`delays`. Every NON-TERMINAL backbone state
  now has `EXPIRE: 'closed'` (ungated, like MARK_PAID); `closed` has none. `INACTIVITY_MS` is kept as
  DATA — the span an external checker uses to compute `expiresAt = lastActivityAt + INACTIVITY_MS` and
  then fire `EXPIRE` (scheduled job / lazy check). The machine owns the transition rule; an outside
  "clock authority" owns *when*.
- Tests: replaced the SimulatedClock suite with EXPIRE-event tests — EXPIRE archives every
  non-terminal state to closed, no-ops on closed, fires with zero permissions (system event).
  **64 unit green; `tsc` clean; no more `TimeoutOverflowWarning`.**
- The two `after` findings stay in `xstate-when-not-to.md` as the negative-space record; that note now
  also states the EXPIRE-event resolution.

Commit E4 correction = `cf20cc3`.

## Step E5 — `@xstate/graph` (the machine as a test generator) (done, 2026-06-14)

`@xstate/graph@3.0.4` (v5-compatible, devDep). Stately Studio / the inspector are browser/web tools;
the headless-testable, transferable capability is **path generation from the machine's own
definition** — fulfilling the `state-modeling-patterns.md` TODO "generate the matrix from the graph".

`domain/claim.machine.paths.test.ts` (run under an all-guards-pass `input` so the full graph is
reachable):
- **Coverage from the graph:** `getShortestPaths(machine, { input })` → assert all 10 backbone
  statuses appear among the reachable states. No hand-driving; the graph proves reachability.
- **Scenario generation:** `getShortestPaths(machine, { input, toState: s => backbone === 'paid' })`
  → the returned path's `steps[].event.type` IS a ready-made event sequence to reach `paid` (contains
  `APPROVE` + `MARK_PAID`). The machine writes the test scenario.

API banked (v5 / graph v3): `getShortestPaths(logic, { input, toState? })`; each path has
`.state.value` (here the parallel `{ backbone, … }` object) and `.steps[]` with `.event`. **66 unit
green** (64 → +2); `tsc` clean. (Full edge-by-edge §2-matrix regeneration from the parallel graph is a
possible Phase G refinement; coverage + scenario generation already demonstrate the principle.)

Commit E5 = `9d4218b`.

## Step E6 — UI wiring (the machine as the decision oracle) (done, 2026-06-14)

Modelling fork (user): **option B** — the machine owns the DECISION; the async request lifecycle
stays in the component. User's reasoning was the project's own rule: don't mix UI/async state with
domain-machine state (option A would put the approve I/O *inside* the machine). So no invoked actor,
no `@xstate/react` live actor — `@xstate/react` was installed then **removed** as unused.

`domain/claim.machine.decide.ts` — `canFireOnMachine(claim, actor, event)`: **rehydrate** a machine
snapshot from the persisted claim (backbone status AND all §3 axes — APPROVE reads fraud from the
fraudCheck REGION (E3b), so restoring only the status would leave it at `idle` and wrongly block) and
return `snapshot.can({ type: event })`. The machine is a **pure decision function** over the claim +
actor — no live actor, so the claim/reducer stays the single source of truth and the two state kinds
never mix. Banked: `.can()` works on a `resolveState(...)` snapshot (no started actor needed).

`app/claims/[id]/page.tsx` — the Approve gate swapped from Phase C's `canPerform(CURRENT_ACTOR, claim,
'APPROVE')` to `canFireOnMachine(claim, CURRENT_ACTOR, 'APPROVE')`. Everything else (load,
approveClaim fetch, loading/error, the synchronous double-fire ref, the AbortController) is unchanged
— that is the request layer, deliberately separate.

Verified: `tsc` clean; `domain/claim.machine.decide.test.ts` (+4 → **70 unit green**) incl. the
fraud-rehydration case (a `flagged` claim blocks APPROVE via the region); **4 e2e green** (approve
flow identical — only the gating source changed); browser smoke — CLM-1001 (EU/cleared) → Can Approve
`true`, CLM-1003 (APAC/running) → `false`, console clean.

Commit E6 = `87fa378`.

## Phase E — COMPLETE

E1 legality (machine ≡ §2 table) · E2 ABAC guards (canPerform fidelity) · E3 parallel sub-states +
cross-region guard · E4 §5 auto-archive as an EXPIRE system event · E5 `@xstate/graph` (machine as
test generator) · E6 UI wiring (machine as decision oracle, option B). Plus the honest
`xstate-when-not-to` findings (wash at pure legality; `after` limits). **Next: Phase E/F check-in →
Phase F (async chaos).** Not yet done (candidates for F/later): the async approve as an invoked actor;
documents/payment cross-region guards; DB layer.

- Commits omit the `Co-Authored-By` trailer (user preference).
