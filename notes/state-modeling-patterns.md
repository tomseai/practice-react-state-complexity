# state-modeling-patterns.md — patterns & decision tree (reference)

> **Status:** reference artifact (consolidated Phase G, 2026-06-15). Criteria, not rules, for
> `useState` vs `useReducer` vs manual machine vs XState — plus the layering (transitions /
> authorization / derived rules / binding), the snapshot-vs-accumulate and conditional-requiredness
> modeling axes, the implicit-phase smell, and testing-by-layer.
>
> Related: `state-kinds-synthesis.md` (the start-here synthesis), `claim-model.md` (the domain),
> `xstate-when-not-to.md` (the negative space), `impossible-states-catalog.md` (the type patterns).

---

## Two questions, two mechanisms — don't conflate them

Most "state" confusion comes from mashing two different questions into one blob of code:

| Question | Mechanism | In this project |
|---|---|---|
| **"What can happen next?"** | **state machine** — transitions between discrete states, with strict rules about which are legal | `claim.machine.ts` / the Phase C transition table |
| **"Given the situation *right now*, what should be true?"** | **derived rules** ("rules engine") — evaluate the current snapshot → decisions (visible / required / readonly / enabled) | how the claim detail UI renders from the current state |

- A state machine is about **sequence**: given state X, what events/states are reachable. It
  is finite, ordered, and says nothing about the UI.
- A derived-rules layer is about **the current snapshot**: it ignores how you got here and
  just maps `(status, sub-states, field values, actor) → presentation/validation decisions`.

The machine **feeds into** the rules layer as *one input among several*. Example from our
domain: whether the **Approve** button is *enabled* depends on the machine (`APPROVE` legal
from `under_review`) **and** on things the machine doesn't track (`fraud_check ≠ flagged`,
actor permission, `amount` within limit). "Can I transition?" is the machine's job; "what
does the screen look like and which fields are editable?" is the rules layer's job.

### Where they blur (and that's fine)

A machine with many guards starts to *resemble* a rules engine; a rules engine may *contain*
a small machine. The point isn't a hard wall — it's to know which question you're answering
so the logic lands in the right place instead of being re-derived ad hoc at every call site.

---

## A third axis: authorization

Beyond "what can happen" and "what should be true", there's **"who/what may cause it"**. In
this project that's the guards layer (`claim.guards.ts`) — see the roles-vs-permissions (ABAC)
open decision in `claim-model.md §4`. Conceptually it's an input to *both* the machine (is the
transition allowed for this actor?) and the rules layer (is this field editable for this
actor?).

So the full stack of "state logic" for a claim:

```
transitions   — what can happen next?            (machine)
authorization — who/what may make it happen?     (guards / permissions)
derived rules — what should be true right now?   (snapshot -> visible/required/readonly)
binding       — wire the above to components      (the only React-specific part)
```

This refines the plan's "Types vs Runtime" pair into a clearer layering: types kill impossible
*shapes*; the machine governs *order*; guards govern *authority*; derived rules govern
*presentation*. Different concerns, separately testable.

---

## Decision tree (to flesh out in Phase G)

Rough escalation ladder — each step is justified only by pain the previous one couldn't hold:

1. **`useState`** — a few independent, unrelated flags. No transition rules worth naming.
2. **`useReducer` + typed events** — several values that change together; you want one event
   to describe one thing happening. (Phase B.)
3. **Manual transition table** — illegal transitions must be *blocked*, not just discouraged;
   transition rules deserve to be inspectable in one place. (Phase C.)
4. **XState** — parallel sub-states, history, delayed/temporal transitions, spawned actors,
   or you want the machine *visualized and simulated*. (Phase E.)
5. **+ a derived-rules layer** — orthogonal to 1–4: add it the moment "what's visible /
   required / readonly" depends on more than the current status (cross-field, permissions).

The interesting failures are at the boundaries: a guard-stuffed `useReducer` that wants to be
a machine, and a machine asked to also answer presentation questions it shouldn't own.

---

## Bounded by design = testable (the core reason the modeling matters)

You don't test a large state space into submission — you **design it small enough to
enumerate**, and then the design hands you the test list.

A naive model is N independent flags → `2^N` combinations, most nonsensical. That isn't
testable: there are too many, and you can't even tell which are valid. Testing degrades into
guessing. Two reductions fix this:

1. **Impossible states → unrepresentable (types, Phase D).** Every impossible combination you
   kill with a discriminated union is a test you *never write* — the combination can't be
   constructed. This shrinks the *representable* space.
2. **Illegal transitions → unreachable (machine, Phase C/E).** The machine enumerates exactly
   which states and transitions exist. This shrinks the *reachable* space.

After both, "infinite" becomes a **finite, enumerable list**.

### The transition table *is* the test matrix

`claim-model.md §2` is a `status × event` grid. It's not just documentation — it's the test
plan:

- a filled cell → assert the transition lands in the right target state;
- a `-` cell → assert the event is a **no-op / rejected** (an illegal transition must not pass).

~10 states × ~10 events ≈ 100 cells = a finite, exhaustive checklist. No "what else should I
try?" — you exhaust the matrix and you're done. And because state is *data, not scattered
code*, you can **generate** these paths from the machine (e.g. XState's `@xstate/graph`
`getShortestPaths` / `getSimplePaths`): the machine is both spec and test generator. (Phase E.)

### Keeping the parallel sub-states bounded

`status × documents × payment × fraud_check × user_edit × network` is a huge product. Keep it
testable without walking the full grid:

- **Most of the product is impossible** → kill it with guards/types; the actually-reachable
  product is a small fraction.
- **The axes are mostly orthogonal** (the "three clocks" split in `claim-model.md §3`) → test
  each axis independently. `network = offline` does not change whether `APPROVE` is legal.
- **Test only the genuine cross-axis rules** — the cross-field dependencies. E.g. *"APPROVE
  requires `documents = verified` AND `fraud_check = cleared`"* is a handful of specific
  interaction tests, not an N-dimensional grid (pairwise/interaction-testing intuition).
- **Boundary values** on numeric guards (`amount <= approvalLimit`): test the edge (limit and
  limit + 1), not random values.

> Rule of thumb: if a state is hard to figure out how to test, that's usually a signal it's
> **poorly bounded**, not that you need more tests. Fix the model, and the tests fall out.

## Testing by layer (informs Phase F)

The payoff of separating the layers is that most of it is **pure** and trivially testable:

| Layer | Test style |
|---|---|
| State machine | pure transition tests — assert every legal and illegal transition |
| Guards / permissions | pure predicate tests — `(actor, claim) -> bool` |
| Derived rules | pure function tests — feed a snapshot, assert the decisions |
| Binding / glue | integration tests |
| Components | light tests; almost no logic to cover |

Async chaos (Phase F) then targets the *seams between* layers (optimistic transition vs server
reject, out-of-order events) rather than re-testing pure logic.

---

## Snapshot vs. accumulating state (a discriminated-union modeling axis)

A variant model (Phase D, `impossible-states-catalog.md`) forces a choice the naive flat record
hides: **does a variant carry only the data of the state it is IN, or also the data accumulated by
states it passed through?**

- **Snapshot** — each variant carries only its current state's companion data. Clean, minimal, kills
  impossible states tightly. But it *loses history*: once a claim leaves `submitted`, the snapshot
  model no longer carries `submittedAt` (the `under_review` / `approved` variants don't declare it).
- **Accumulating** — historical facts persist along the lifecycle. `submittedAt` appears at
  `submitted` and stays through every later state. Modelled with **layered intersections**
  (`type PostSubmission = ClaimBase & { submittedAt: string }`, which all post-submit variants
  extend) or a separate append-only history/event log alongside the current-state variant.

Neither pure extreme is automatically right:

- Pure snapshot drops audit trail a real system needs (an insurer must keep `submittedAt` forever).
- Pure "everything required on the base" is wrong for early states (a `draft` has no `submittedAt`),
  so accumulation must be *staged* (the layered-intersection shape), not flattened into the base as
  optional — optional reintroduces representable absence, the very thing the union removed.

**This project chose snapshot (Phase D, decision A)** because the exercise was about killing the §6
shape errors minimally, the dropped timestamps aren't displayed, and the seeds carry no real history.
A production claim system would lean accumulating (or event-sourced). The transferable point: when a
discriminated union "loses a field you expected to still be there", that's not a bug in the union —
it's the model asking you to decide whether that fact is *state* (snapshot) or *history*
(accumulate), and to encode the answer rather than smuggle it back as an optional field.

## Conditional / progressive requiredness (a field that becomes required by status)

A distinct **third kind of field** in a workflow entity — separate from *system* fields (the transition
writes them atomically with the status) and *authorization*. These are **user-entered** fields that are
optional early (`draft`) and **become required at a later status** (e.g. `conclusion` must exist to enter
`approved`), and stay required thereafter. It wears **two hats**:

1. **Transition precondition** — a guard / value invariant on *entering* the status ("can't `approve`
   without `conclusion`"). Same shape as `canApprove` requiring `documents = verified`.
2. **Structural invariant while in (and after) the status** — `status ≥ approved ⟹ conclusion present`,
   forever after.

It is the **accumulate** case of the snapshot-vs-accumulate axis above: once required, it persists, so the
later variants carry it as required (a layered intersection). This is a concrete instance where
*accumulate*, not snapshot, is the right call.

Model it across layers, each doing its own job — and note the same invariant is protected in **two
independent places** on purpose:

| Concern | Mechanism |
|---|---|
| **Structural invariant** (`status ⟹ field present`) | the DU variant carries it as **required** (FE) **+ a conditional CHECK constraint** (DB): `CHECK (status < X OR field IS NOT NULL)` — the relational "make illegal states unrepresentable" (`impossible-states-catalog.md`) |
| **Transition precondition** (to *enter* the status, field must be set) | the transition **guard** (proc / machine) + the FE "can submit?" derived rule |
| **"What's required right now"** (so the UI enforces it *before* the transition) | the **derived-rules layer** — a pure function of status; the sibling of `canFieldEdit` |

Two payoffs (both showed up in a real testing problem):

- **Valid-by-construction seeds.** With the conditional CHECK, an entity *cannot* sit in `approved` without
  `conclusion` — a test fixture (or admin tool, or migration) **physically can't create the impossible
  state**, so a transition test built on it can't false-pass or false-fail. The invariant lives where
  *every* writer passes (the schema), not only on the happy-path transition.
- **Two guards of one invariant cross-check each other.** If the transition gate wrongly lets you in
  without the field, the CHECK constraint **rejects the commit** — catching the gap in the gate. (And the
  inverse: the gate gives a friendly error before the DB's blunt one.)

> The tell: an optional field whose presence *"depends on what status we're in"* is a **conditional
> invariant**, not a plain nullable column. Encode "status ⟹ required" where every writer passes (a CHECK
> constraint / the variant type), **gate** the transition on it, and expose **"required now?"** as a derived
> rule — three jobs, three layers, one invariant.

## Implicit phase in nullable fields → the price is a "derived-actions" function

A very common real-world shape, especially around **multi-step approval workflows** (an item moves
author → reviewer → second approver → close, each step claiming/approving/rejecting). The record is a
**flat bag of nullable companion fields** — `reviewerUid?`, `reviewerReviewedAt?`, `reviewerApproved?`,
`approverUid?`, `approverApproved?`, plus a coarse `statusId`. The **workflow phase is not a field**:
it is *reconstructed at read time* by probing which combination of those nullables is currently set.

The symptom (and it looks reasonable) is a single pure function:

```
getActionsState(snapshot, currentActor, access) -> {
  canEditX, canEditY, ...                    // derived UI rules: what's editable now
  actions: Action[]                          // legal + authorized actions for THIS actor now
  perItemActions: Record<id, Action[]>       // the same, per sub-entity
}
```

…implemented as a chain of `if (phase-probe) { grant; return }` blocks, deny-by-default at the top.
**This part is good** — it's a batch `.can()` (our `canPerform` computed for the whole screen at once),
pure, single-source, deny-by-default, and it cleanly separates *group membership* (a permission bundle:
"a reviewer may claim this") from *identity match* (`actor.uid === snapshot.reviewerUid`: "you are THE
assigned reviewer") — exactly the ABAC permission-⊗-attribute split (§4).

The trap is **what it sits on**: an implicit machine encoded in nullable fields. The function has to
reverse-engineer the phase, and that costs four things — all of them this project's core lessons:

1. **Representable impossible states.** Nothing stops `approverApproved: true` with `approverUid: null`,
   or `reviewerReviewedAt` set with `reviewerUid: null`, or `statusId = Approved` with `approverReviewedAt
   = null`. The type permits the nonsense; the function must defensively probe around it.
   (`impossible-states-catalog.md` #1 — the variant should carry exactly its phase's data.)
2. **Load-bearing order + silent fall-through.** The `if` blocks must run in a precise order, and any
   field combination that matches none returns the deny default — indistinguishable from a deliberate
   "no actions". A reviewer-rejected-but-no-approver case, say, only behaves if an *unencoded* invariant
   ("rejected ⟹ statusId = Rejected, caught at the top") holds. There is no `assertNever`; nothing is
   exhaustive.
3. **Invariants held by the backend, not the types = derived drift at the data layer.** Correctness
   depends on `statusId` staying in sync with the constellation of timestamps/uids/bools. The moment
   they diverge, the actions are wrong. (`async-bug-catalog.md` #4 — *compute, don't store* — but now
   the "stored derived value" is the whole coarse status duplicating what the flags already imply.)
4. **Legality and authorization fused.** Phase detection (what's possible now) and actor checks (who may)
   are interleaved in the same blocks, so you can't test "what is this phase" independently of "who is
   asking".

**The fix is the A→D arc.** Make the **phase a discriminated union** (`{ phase: 'awaiting_review' } |
{ phase: 'in_review'; reviewerUid } | { phase: 'awaiting_approval'; reviewerUid; reviewerApproved: true }
| …`) so the function `switch`es on `phase` exhaustively instead of probing six nullables in a fragile
order; the impossible combinations become unconstructable and the fall-through disappears. A small
**transition table** then separates *which actions the phase allows* from *which the actor may fire* —
the batch `.can()` projection survives unchanged, but now it reads a phase instead of guessing one.

> The tell: **if you need a function to figure out *what state you're in*, the state isn't modelled —
> it's implied.** A `getActionsState` is healthy when it answers "*what may I do from this phase?*"; it's
> a smell when half its body is busy deciding *which phase this even is* from scattered optional fields.

## Captured / future work

Done in Phase G:

- [x] Decision tree as a flowchart with examples — lives in `state-kinds-synthesis.md` §3.
- [x] "Implicit phase in nullable fields → derived-actions function" smell (added 2026-06-15 from a
      real-world `getActionsState`-style example; re-expressed generically — section above).
- [x] "Conditional / progressive requiredness" — accumulate invariant + conditional CHECK constraint +
      transition gate + derived "required now" rule, plus the valid-by-construction-seed testing payoff
      (added 2026-06-15 — section above).
- [x] Generate the transition-matrix tests from the machine (`@xstate/graph`) — done in E5
      (`claims/domain/claim.machine.paths.test.ts`).
- [x] Cross-link the finalized `xstate-when-not-to.md` (see header).

Open (future, not blocking — the patterns themselves are documented):

- [ ] A literal before/after code snippet: the same feature as scattered `useState` flags vs. the
      layered version. (The runnable "after" already lives in `claims/examples/review-workflow-phases.ts`.)
- [ ] A minimal repro test for the "guard-heavy reducer wants to be a machine" smell. (The smell is
      named in `state-kinds-synthesis.md` §4; a repro would make it concrete.)
