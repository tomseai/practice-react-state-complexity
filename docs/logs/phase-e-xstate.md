# Phase E - XState v5

Status: in progress (2026-06-13) — E1 (backbone) + E2 (guards) done; parallel sub-states (E3) next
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

## Next

E3 — parallel sub-states (§3: documents / payment / fraud_check as parallel regions). This is where
the hand-rolled table can't compete: it would need a separate table per axis + manual coordination of
the "three clocks". Then E4 history/temporal/actors, E5 visualize/simulate, E6 (optional) UI wiring.

- Commits omit the `Co-Authored-By` trailer (user preference).
