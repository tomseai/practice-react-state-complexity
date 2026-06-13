# Phase C - Manual transition table + guards

Status: done (2026-06-13) — table + guards + wiring, 42 unit tests; check-in → Phase D
Started: 2026-06-13

## Goal (from plan)

The heart. Encode the §2 `status × event` table by hand + guards (ABAC, §4) +
side effects. The "I'm hand-rolling a state machine" realization lands here. This
is the DOMAIN state machine — distinct from Phase B's UI/async reducer.

Three layers: (1) transition table = legality; (2) guards = authorization
(permission + attributes); (3) wiring + tests.

## Step 1 — Transition table + test matrix (done, 2026-06-13)

`domain/claim.transitions.ts` (agent scaffolded the structure + helpers; **user
encoded the table**):
- `ClaimEventType` union — the 10 backbone events.
- `TRANSITIONS: Record<ClaimStatus, Partial<Record<ClaimEventType, ClaimStatus>>>`
  — the §2 matrix as data; **illegality modelled by absence** (no `-` runtime ifs).
- `nextStatus(status, event)` → next `ClaimStatus | null`; `canFire(...)` → boolean.
  Legality only — authorization-agnostic.

User encoded all 9 remaining rows; agent reviewed cell-by-cell against §2: **all
16 transitions correct, none missing/extra**, terminal-ish statuses right
(`paid`/`rejected` → only `CLOSE`; `closed` → only `REOPEN`; `MARK_PAID` only on
`approved`; `reopened` re-enters `under_review`).

Test harness: **Vitest** added (`test:unit = vitest run`; config matches only
`*.test.ts` so Playwright's `*.spec.ts` are not picked up; node env for pure
domain). `domain/claim.transitions.test.ts` is the **test matrix** — restates §2
independently: every legal transition, every other cell illegal, exactly-16
count, single-exit terminals. **19 tests green.** This is the seeds' "transition
table = test matrix / bounded by design = testable" made real.

Commit `fbace3a`. `tsc` clean.

## Step 2 — ABAC guards (done, 2026-06-13)

`domain/claim.guards.ts` (agent scaffolded `Actor`/`Permission` types, the §4
`REQUIRED_PERMISSION` map, `hasPermission`, and `canApprove` as a worked example;
**user modelled `canReject`**).

- `canApprove` (§4): permission + `amount ≤ approvalLimit` + same `region` +
  `fraudCheck === 'cleared'` + `actor ≠ claimant`.
- `canReject` (user): permission + same `region` + `actor ≠ claimant`. **Omits**
  `approvalLimit` (a denial authorizes no payout) and `fraudCheck` (you may reject
  a flagged claim).

Key lesson banked: a guard checks the **actor's authority/scope**, not the
**claim's merit**. The user's first attempt treated the attribute checks as
"reasons the claim looks bad → may reject" — which both let through cross-region
rejects and blocked rejecting a clean claim. Authorization ≠ grounds-for-decision.

Test: `domain/claim.guards.test.ts` — positive + negative for both, plus the
cases that distinguish reject from approve (over-limit / flagged / clean are all
rejectable). 16 guard tests; **35 unit tests total green**. Commit `5664b36`
(scaffold `c2ab5dd`).

## Step 3 — Wiring (done, 2026-06-13)

Added `canPerform(actor, claim, event)` in `claim.guards.ts` = **legality**
(`canFire` from the transition table) **AND authorization** (routed per event:
APPROVE→`canApprove`, REJECT→`canReject`, others→`hasPermission`). Added a mock
`CURRENT_ACTOR` (`lib/current-actor.ts`; EU, high limit, all permissions, distinct
id so never the claimant).

The claim-detail Approve button now derives its enabled state from
`canPerform(CURRENT_ACTOR, claim, 'APPROVE')` (plus not-in-flight) instead of an
ad-hoc `status === 'under_review'` string; `handleApprove` guards on it too. So an
illegal-from-status or unauthorized approve is impossible from the UI, sourced
from the domain rules.

`canPerform` unit tests: legal+authorized, illegal-but-authorized (draft),
out-of-region, REJECT routing, permission-only present/absent, MARK_PAID (system
event → always false). **42 unit + 4 e2e green.** Commit `4b6e70f` (+ chore
`78135e5`: Prettier config + reformat).

## Phase C — complete

All three layers done and tested: transition table (legality) + ABAC guards
(authorization) + `canPerform` wiring into the UI. The "hand-rolled state machine"
is real and locked by 42 unit tests. **Next: Phase C/D check-in → Phase D**
(discriminated unions: make §6 impossible states unrepresentable; exhaustive
`switch` with `never`).

- Not yet wired: REJECT and the other events have no UI trigger yet (only APPROVE).
  The domain supports them (`canPerform`); UI buttons can come when needed.
- Commits omit the `Co-Authored-By` trailer (user preference).
