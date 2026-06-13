# State kinds — synthesis (CAPSTONE SEED, filled in Phase G)

> **Status:** seed, outlined 2026-06-13 (user-requested capstone). The single "conclusion"
> doc that ties the whole project together: the **kinds** of state, **how they evolve**, **when
> each pays off**, and **which states to keep separate / never mix**. Fill in Phase G, once E3–F
> have produced the parallel-states + async-chaos evidence.
>
> This is the "start here" overview; it links down into the deeper artifacts rather than
> repeating them: `claim-model.md` (domain), `impossible-states-catalog.md` (types),
> `state-modeling-patterns.md` (layering + decision tree), `async-bug-catalog.md` (async),
> `xstate-when-not-to.md` (the negative space).

---

## 1. The kinds of state (taxonomy)

A "claim's state" is really several different kinds living at once. Name them — most confusion is
mixing them:

- **Backbone / domain status** — the one ordered lifecycle (`draft → … → closed`). A *machine*.
- **Parallel sub-states** — independent axes alongside the backbone (documents / payment /
  fraud_check / user_edit / network) — the "three clocks" (human / system / client). *Parallel
  regions.*
- **Async / request lifecycle** — the UI's view of a fetch or mutation (loading / success / error).
  Transient, its own lifecycle. *Invoked/spawned actor*, not a domain state.
- **Derived / presentation** — computed from the snapshot (`canApprove`, editable, show-error).
  *Not state* — a function of the others.
- **Authorization** — who/what may cause a transition (ABAC guards). An *input* to both the machine
  and the derived layer, not a state itself.

> _(Phase G: one table — kind · question it answers · where it's modeled · example from the app.)_

## 2. How they evolve

- **Tooling escalation (the project's A→E arc):** `useState` (A) → `useReducer` + typed events (B) →
  manual transition table (C) + discriminated unions (D) → XState (E). Each step justified only by
  pain the previous couldn't hold.
- **Representation evolution:** optional-field flat record → discriminated union (kills impossible
  *shapes*); ad-hoc `setX` → events → table → machine (governs *order*).

> _(Phase G: before/after of the SAME feature at each rung; the felt-pain that forced each step.)_

## 3. When each pays off

- **Types (discriminated unions):** the moment an impossible *shape* is representable — kill it at
  compile time. (`impossible-states-catalog.md`.)
- **Machine (table → XState):** when illegal *transitions* must be *blocked*, not just discouraged,
  and the rules deserve to live in one inspectable place.
- **XState specifically — honest:** a *wash* (even heavier) at pure legality on a single backbone;
  it pays off with **parallel sub-states + cross-region guards**, history / temporal transitions,
  spawned actors, and free visualization/simulation. (`xstate-when-not-to.md`.)
- **Derived-rules layer:** the moment "what's visible / required / readonly" depends on more than the
  current status (cross-field, permissions).

> _(Phase G: the decision tree from `state-modeling-patterns.md` as a real flowchart with claim
> examples per node; the E3/F evidence for the XState tipping point.)_

## 4. What NOT to mix — keep these separate

The payoff of the whole project: knowing which question you're answering so logic lands in the right
layer instead of being re-derived ad hoc.

- **The four layers** — transitions (order) · authorization (authority) · derived rules
  (presentation) · binding (glue). Don't let a guard-stuffed reducer become a covert machine, and
  don't ask a machine to answer presentation questions.
- **Parallel region vs invoked actor vs derived flag** — independent stateful axis with its own
  events → region; transient/own-lifecycle → actor; computable from the snapshot → derived, not
  state at all. (Don't model every UI boolean as a parallel region — that re-creates 2^N inside the
  machine.)
- **Don't store derived state** — it drifts; compute it. (`async-bug-catalog.md` #4.)
- **State vs history (snapshot vs accumulate)** — decide whether a fact is current-state or
  historical and encode it; don't smuggle history back as an optional field.
  (`state-modeling-patterns.md`.)
- **UI presentation state ≠ domain machine state** — the request lifecycle (loading/error) and the
  domain backbone are different machines/owners; keep them apart.

> _(Phase G: a short "smells" list — the symptom that says you've mixed two kinds — with the fix.)_
