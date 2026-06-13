# Phase D - Discriminated unions

Status: in progress (2026-06-13) — step 1 done (model + matcher + lock); migration next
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

## Step 2 — Migration (next)

Fold the union into `claim.types.ts` (delete the flat `interface Claim`); migrate
consumers: `lib/mock-claims.ts` seeds → variant shapes (biggest piece), the approve
MSW handler → construct a valid `approved` variant, `ClaimDetailView` → render
companion fields via the exhaustive switch, `claim.guards.test.ts` factory → emit
valid variants. `guards.ts`/`transitions.ts` themselves are unchanged (base + status
only).

- Commits omit the `Co-Authored-By` trailer (user preference).
