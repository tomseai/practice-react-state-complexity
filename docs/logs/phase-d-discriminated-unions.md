# Phase D - Discriminated unions

Status: done (2026-06-13) — model + matcher + lock + migration; check-in → Phase E
Started: 2026-06-13

## Goal (from plan)

Make the §6 TYPE-tagged impossible states compile-time **unrepresentable** (not
caught with runtime `if`/throw). Exhaustive `switch` with `never`. Parallel
sub-states already have their own unions (§3) — orthogonal, kept in the base.

Scope reminder — §6 splits by discipline; Phase D only owns the **type** ones:
- **type** (Phase D kills): #1, #5, #7, #8, #10.
- **guard/invariant** (stay in `claim.guards.ts`): #6 (approve & fraud flagged),
  #9 (closed[rejected] & payment paid), and the #7 self-review note.
- **derived rule** (computed, not stored): #4 (editability).

## Step 1 — Model + exhaustive matcher + compile lock (done, 2026-06-13)

Drill Mode: agent scaffolded the mechanism + two worked-example variants
(`draft`, `approved`); **user modelled the remaining 8 variants**, reviewed
cell-by-cell against §6.

`domain/claim.model.draft.ts` (draft so flat-`Claim` consumers keep compiling
until the migration step):
- **`ClaimBase`** — always-present identity/amount + the §3 parallel sub-state
  axes (`documents`/`fraudCheck`/`payment`). Orthogonal to status: we do NOT
  enumerate the 10×4×4×4 product; independent axes stay independent.
- **`ClaimStatusVariant`** — discriminated on `status`; each branch carries ONLY
  what is true exclusively in that state. Narrowing used only where it always
  holds: `approved` → `documents:'verified'` (#5) and `paid` → `payment:'paid'`.
  Companion data: `submitted.submittedAt`, `under_review.reviewerId` (#7),
  `approved.{approvedAt,approvedBy}` (#1), `paid.paidAt`, `rejected.{rejectedAt,
  rejectionReason}`, `closed.{closedAt,closeReason}` (#8), `reopened.{reopenedAt,
  reopenReason}` (#10).
- **`Claim = ClaimBase & ClaimStatusVariant`**; `assertNever(x: never)` helper.

Key modelling lessons banked:
- **Variant = discriminant + state-exclusive data only.** User's first `submitted`
  duplicated every base field; corrected — `&` already supplies the base, so
  repeating it is noise + drift risk.
- **Over-constraining is a bug too.** User's first `under_review` pinned
  `documents:'uploaded'`, which makes a legit `under_review` with verified/rejected
  docs unrepresentable. Narrowing is valid only when it holds in EVERY instance of
  that state (true for `approved`→verified, false for `under_review`). A type that
  is too tight forbids legal states; too loose admits illegal ones — it must fit
  exactly.
- **self-review (`reviewerId ≠ claimantId`) stays a GUARD** (user's call), matching
  §6's invariant tag — types carry the field, the guard enforces the relation.

`domain/claim.match.ts` — `summarizeClaim(claim)`: exhaustive `switch` over the 10
variants ending in `default: return assertNever(claim)`. Demonstrates (1) narrowing
gives type-safe companion access, (2) deleting any case / adding an 11th status
breaks compilation.

`domain/claim.types.compile-test.ts` — the type-level analogue of the Phase C
transition test matrix. No runtime tests (filename `*.compile-test.ts` is excluded
from vitest); verified by `tsc --noEmit`. Positive controls construct valid claims;
five `@ts-expect-error` lines assert #1/#5/#7/#8/#10 cannot be constructed, plus a
narrowing-discipline check (`claim.approvedAt` errors without narrowing). If the
model is loosened so an error disappears, tsc fails with "unused @ts-expect-error"
— the lock breaks loudly.

`domain/claim.match.test.ts` — vitest: summary for all 10 variants, companion data
read after narrowing, all 10 statuses sampled. **45 unit tests total green** (42 →
+3). `tsc` clean (locks firing).

Commit: `4553202` (model + matcher + lock; not yet wired — app still on flat Claim).

## Step 2 — Migration (done, 2026-06-13)

**Modelling fork resolved (user): snapshot model (option A).** A variant carries
only the data of the state it is IN; historical timestamps are not retained once
the claim moves on (e.g. `under_review`/`approved` seeds no longer carry
`submittedAt`). Accumulation (option B — `submittedAt` persisting along the
backbone via layered intersections) is the production-audit choice but adds type
complexity and changes the agreed union; rejected for this exercise. The tradeoff
is a candidate note for `state-modeling-patterns.md`.

- Folded the union into `domain/claim.types.ts` (replaced the flat `interface
  Claim`; kept the sub-state aliases; moved `assertNever` here). Deleted
  `claim.model.draft.ts`; repointed `claim.match.ts` / `claim.match.test.ts` /
  `claim.types.compile-test.ts` imports to `./claim.types`.
- `lib/mock-claims.ts` — 8 seeds rewritten as variants; `under_review` seeds got a
  `reviewerId`, `submittedAt` dropped from non-`submitted` states, `approved` keeps
  `approvedAt`/`approvedBy` + `documents:'verified'`.
- `lib/mocks/handlers.ts` — approve no longer mutates fields onto the old variant
  (the union forbids it); it builds a NEW `approved` variant (with
  `documents:'verified'`) and swaps it into the store by index.
- `app/claims/_components/ClaimDetailView.tsx` — companion fields now render via an
  EXHAUSTIVE `switch` (`companionFields` + `assertNever`) instead of ad-hoc
  `claim.approvedAt` access (which no longer type-checks off the approved variant).
- `domain/claim.guards.test.ts` — factory now emits a valid default `under_review`
  variant (with `reviewerId`) and `as Claim`-casts when a test overrides `status`
  (guards read only base + status, so companion data is irrelevant there).
- `guards.ts` / `transitions.ts` / reducer / api / list / gallery — UNCHANGED
  (they touch only base fields + status). Verified: `tsc` clean (locks still
  firing), 45 unit + 4 e2e green, browser smoke (under_review shows `reviewer`,
  approved shows `approved at`/`by`, approve gating correct, console clean).

Commit migration = `504de24`.

## Phase D — complete

§6 type-tagged impossible states (#1/#5/#7/#8/#10) are unrepresentable and locked;
the app runs entirely on the discriminated union with exhaustive matching. Guard/
invariant (#6, #9) and derived (#4) states remain out of scope by design.
**Next: Phase D/E check-in → Phase E (XState v5).** Candidate side-quests before E:
populate `notes/impossible-states-catalog.md` (the primary artifact) with the
type patterns, and note the snapshot-vs-accumulate tradeoff.

- Commits omit the `Co-Authored-By` trailer (user preference).
