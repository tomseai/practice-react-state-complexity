# Impossible-states catalog

> Primary artifact. TypeScript patterns that make impossible states **unrepresentable** — so the
> bad combination can't be constructed, rather than caught at runtime with `if (...) throw`. Each
> entry must pass the **transferability test**: useful to a developer in a different project,
> without context from this codebase.
>
> Per the project's learning protocol, the **Prevention** line is written by the user in their own
> words. The rest (the impossible state, the naive shape, the type pattern, the boundary) is drafted
> by the agent. Source phase: D. Domain map of the impossible states: `claim-model.md §6`.
>
> Scope: types kill nonsensical **shapes**. They do *not* kill illegal **transitions** (machine —
> `claim.transitions.ts`), unauthorized actions (guards — `claim.guards.ts`), or value/relation
> invariants (see #5 boundary). Know which tool owns which — `state-modeling-patterns.md`.

---

## #1 — Missing required companion data → discriminated union on the discriminant

- **Impossible state:** a record claims a status but lacks the data that status *means*. E.g.
  `status: 'approved'` with no `approvedAt` / `approvedBy` (an approval is an act by a person at a
  time); `closed` with no `closeReason`; `reopened` with no `reopenReason`; `under_review` with no
  `reviewerId`. (`claim-model.md §6` #1, #8, #10, #7.)
- **Naive shape that allows it:** one flat record where companion data is optional, so every field
  is independently present-or-absent — `2^N` combinations, most invalid:
  ```ts
  interface Claim {
    status: 'draft' | 'submitted' | 'approved' | 'closed' | /* … */;
    approvedAt?: string;   // optional → 'approved' with no approvedAt is representable
    approvedBy?: string;
    closeReason?: CloseReason;
    reviewerId?: string;
  }
  ```
- **Type pattern that forbids it:** make `status` a **discriminant** and give each variant exactly
  the companion data that state requires (required, not optional). The base holds always-present
  fields; `&` combines them:
  ```ts
  type ClaimStatusVariant =
    | { status: 'draft' }
    | { status: 'under_review'; reviewerId: string }
    | { status: 'approved'; approvedAt: string; approvedBy: string }
    | { status: 'closed'; closedAt: string; closeReason: CloseReason };
  type Claim = ClaimBase & ClaimStatusVariant;
  ```
  Now `{ status: 'approved' }` without `approvedAt` is a compile error — the bad shape can't be built.
- **Transferable note:** any "entity with a lifecycle + per-stage data" — orders, payments, jobs,
  uploads, feature-flag rollouts. The smell is a wide record of optional fields where the comment
  says "only set when status is X". That comment is a discriminated union waiting to happen.
- **Prevention:** define one variant per status with its companion fields **required** (not
  optional), so the missing-data shape can't be constructed. This only *partially* removes impossible
  states — it kills the shape class; illegal transitions and value/relation invariants still need the
  machine and guards.

---

## #2 — A parallel axis that's always coupled to a state → narrow it inside the variant

- **Impossible state:** `status: 'approved'` while `documents ≠ 'verified'`. The approval decision
  rests on verified evidence, so an approved claim with missing/uploaded/rejected docs is nonsense.
  (`claim-model.md §6` #5.)
- **Naive shape that allows it:** `documents` is an independent axis on the record, free to hold any
  of its values regardless of status — so `{ status: 'approved', documents: 'uploaded' }` is legal.
- **Type pattern that forbids it:** in the variant, **narrow** the axis to the only value valid in
  that state. The intersection `DocumentsState & 'verified'` collapses to `'verified'`:
  ```ts
  | { status: 'approved'; approvedAt: string; approvedBy: string; documents: 'verified' }
  ```
  The axis still lives on `ClaimBase` as the full union for every other state; only the `approved`
  variant pins it.
- **Caveat — only when the coupling holds in EVERY instance of that state.** `approved ⇒ verified`
  always holds, so it's a type rule. Contrast `approved ⇒ fraud_check cleared` (§6 #6): you'd *think*
  it's the same, but it's enforced as a **guard**, not a type — see the boundary section below. If
  you pin an axis that *can* legitimately vary in that state, you've made a real state
  unrepresentable (that's #4).
- **Transferable note:** use for "this flag is forced once you reach this state" couplings —
  `state: 'shipped'` ⇒ `trackingNumber` present, `plan: 'free'` ⇒ `seats: 1`. It's the same
  variant-carries-its-data idea applied to a *shared* field instead of a private one.
- **Prevention:** for a shared property that must hold one definite value in a given state (e.g.
  `documents` must be `'verified'` once `approved`), narrow it to that literal inside the variant —
  tightening the union beyond pattern #1. Only when that value truly holds for every instance of the
  state (otherwise it becomes #4).

---

## #3 — A growing union with forgotten cases → exhaustive matching with `never`

- **Impossible state (latent):** not a stored bad shape but a *handling gap* — code that switches on
  the discriminant and silently does nothing (or returns `undefined`) for a variant it forgot,
  especially after an 11th state is added later.
- **Naive shape that allows it:** a `switch` with no default guard, or `if/else if` chains — adding a
  variant compiles fine and the new case falls through unhandled.
- **Type pattern that forbids it:** end the `switch` with a `default` that assigns the value to
  `never`. If any case is unhandled, the value isn't narrowed to `never` and it fails to compile:
  ```ts
  function assertNever(x: never): never { throw new Error(`Unhandled: ${JSON.stringify(x)}`); }

  switch (claim.status) {
    case 'draft':        return …;
    /* … every variant … */
    default:             return assertNever(claim); // compile error if a case is missing
  }
  ```
  Bonus: inside each `case`, the value is **narrowed** to that variant, so its companion fields are
  accessible with no optional-chaining or `!` — and a field that doesn't belong to that variant is a
  compile error, not a runtime `undefined`.
- **Transferable note:** the safety net that makes #1/#2 pay off over time. Adding a variant turns
  "hope you found every switch" into a compiler to-do list. Works for any discriminated union —
  Redux actions, AST nodes, parser tokens, API response variants.
- **Prevention:** end every `switch` over the union with a `never` default (`assertNever`); the
  compiler then checks that every variant we defined is handled, so a forgotten — or newly added —
  state is a compile error instead of a silent fall-through.

---

## #4 — Over-constraining: a type too tight forbids legal states

- **Impossible state (inverted):** the opposite failure — the type rejects a combination that is
  actually valid. E.g. pinning `under_review` to `documents: 'uploaded'`. During review a reviewer
  may already have *verified* some docs or *rejected* others, so a legitimate `under_review` claim
  with `documents: 'verified'` becomes unrepresentable.
- **Why it's a bug too:** under-constraining admits illegal states (you can build nonsense);
  over-constraining forbids legal ones (you can't build something real). Both are modeling errors —
  the type must fit the state space **exactly**, not loosely and not tightly.
- **Fix:** narrow an axis (pattern #2) **only** when the value is invariant across *every* instance
  of that state. If the axis can legitimately vary there, leave it as the full union on the base.
  Test the question "is there a real claim in this state with a different value?" — if yes, don't pin
  it.
- **Transferable note:** watch for it when reusing a narrowed shape "because it's usually true". "All
  our shipped orders have a tracking number *so far*" is sampling, not an invariant. Narrow on rules,
  not on current data.
- **Prevention:** over-constraining is a bug too — if a narrowing forbids a state that is actually
  valid, you've made a *possible* state unrepresentable, which is itself the bug. Narrow only on
  genuine invariants so the type fits the real state space exactly.

---

## Boundary — what types should NOT try to kill

Not every impossible state is a shape. Forcing these into the type system produces brittle,
over-engineered types; they belong to other layers (`state-modeling-patterns.md` layering).

| §6 | Impossible state | Why not a type | Owns it |
|---|---|---|---|
| #6 | `approved` & `fraud_check = 'flagged'` | fraud is an async axis that can hold any value at a given status; "cleared before approve" is a *runtime precondition*, not a property of the approved shape | **guard** (`canApprove`) |
| #9 | `closed(reason='rejected')` & `payment = 'paid'` | couples two independent fields' *values*; a single-variant rule can't express "these two must agree" without exploding the union | **cross-field invariant** |
| #7′ | `under_review` with `reviewerId === claimantId` (self-review) | a *relation between two values*, not the presence of a field; types carry `reviewerId`, they can't say "≠ that other id" | **guard** |
| #4 | `user_edit ∈ {dirty,…}` outside `draft`/`needs_info` | `user_edit` is client-local, not persisted on the claim; editability is computed | **derived rule** |

Rule of thumb: types kill **shapes** (which fields exist together). Runtime kills **values and
relations** (this field equals/agrees-with/is-within that one). When a "type" rule needs to compare
two values or read a runtime axis, it's a guard or an invariant, not a discriminated union.

---

## Map: `claim-model.md §6` → discipline → pattern

| §6 item | discipline | killed by |
|---|---|---|
| #1 approved w/o approvedAt/By | type | #1 |
| #5 approved & documents≠verified | type | #2 |
| #7 under_review w/o reviewerId | type | #1 |
| #8 closed w/o closeReason | type | #1 |
| #10 reopened w/o reopenReason | type | #1 |
| #6 approved & fraud flagged | guard | boundary |
| #9 closed(rejected) & paid | invariant | boundary |
| #7′ self-review | invariant (guard) | boundary |
| #4 edit outside draft/needs_info | derived rule | boundary |

(Seed #2 `paid` while `draft` and seed #3 `documents=verified` while `submitted` are backbone-vs-axis
ordering invariants — same family as #5/#6: pin the axis on the variant where the coupling always
holds, else a guard.)
