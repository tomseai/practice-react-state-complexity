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

## 5. Protecting the invariant — the unifying thread

Under every section above is one idea: **don't let an invalid state in.** An *invariant* is a truth that
must always hold for the thing to be valid (`approved ⟹ approvedAt`; `ownerApproved ⟹ ownerUid ≠ null`).
The whole project is two ways to protect it, at two levels:

| Level | Principle | Guarantee | In this project |
|---|---|---|---|
| **Compile-time** | *Make illegal states unrepresentable* (Minsky, F#/TS) | the state **can't be written** | discriminated unions (`impossible-states-catalog.md`) |
| **Runtime / OO** | *Encapsulation is the protection of invariants* (Meyer's class invariant + Design by Contract; DDD aggregate; "getters/setters destroy encapsulation" — Seemann) | the state **can't be reached** | private setters + transition methods on an aggregate; guards at every door (#6) |

They are the **same goal at two altitudes**: a type union says "you can't construct it"; an encapsulated
aggregate says "you can't mutate into it". You don't need both *on the same side* — you need the invariant
protected *somewhere* on each side.

### Which invariant, which mechanism

Crucially, a discriminated union protects only **one kind** of invariant: the **structural** one — *"this
state requires this data"* (co-occurrence: `approved ⟹ approvedAt`). It makes each state valid **in
isolation**. It does **not** protect *ordering* (it won't stop you constructing `approved` directly,
skipping the sequence), nor *value*, *authority*, or *concurrency* invariants — those depend on runtime data
the type can't see. Each kind has its own guardian:

| Invariant kind | Example | DU? | Protected by |
|---|---|---|---|
| **structural** (state ⟹ its data) | `approved ⟹ approvedAt` | ✅ compile-time | discriminated union (`impossible-states-catalog.md` #1) |
| **ordering** (which state may follow which) | `approved` only from `under_review` | ❌ | transition table / machine (Phase C/E) |
| **value** | `amount ≤ approvalLimit` | ❌ | guard (runtime predicate) |
| **authority** | `actor ≠ claimant` (no self-review) | ❌ | guard / ABAC (§4) |
| **concurrency** | no write on a stale version | ❌ | version / If-Match (`async-bug-catalog.md` #9) |

This is exactly the layering: **types kill the shape, the machine governs order, guards govern
value/authority, the version governs staleness.** A union "losing" the ability to enforce `amount ≤ limit`
isn't a gap in the union — it's a different invariant that belongs to a different layer.

And this is *why encapsulation is the heavier hammer*: a transition method is **runtime + arbitrary code**,
so one method can protect **several kinds at once** — ordering (`if Status != …`), authority
(`if actor != …`), and structural (it sets the field cluster + status together). The union protects the
structural invariant **for free at compile time**; the aggregate protects all four **at runtime**. Use the
union to make the shape unrepresentable, and the machine/guards/version (or a single encapsulated method) for
the rest.

**The inverse is the bug we kept hitting.** A flat record of nullable fields with public setters (an
**anemic domain model**, Fowler) protects the invariant at *neither* level: the type permits the nonsense
and any code can set the fields. So the invariant survives only by **discipline**, unguarded — and the cost
lands on **every reader**, which must defend against violations ad hoc (the order-dependent "implicit phase"
`if`-chain in `state-modeling-patterns.md`). *Where the invariant isn't protected at the boundary, you pay
for it in every consumer.*

**Across the client/server boundary** (Phase F's lesson): protect on *both* sides, by the means each has.
The **server is the authority** → it protects by **encapsulation** (transition methods, every door guarded —
UI, webhook, queue, cron — #6) and by being the one that enforces ordering/concurrency (optimistic version,
#9). The **client** protects by **types** (a discriminated union) or, when the wire shape is a loose DTO it
doesn't control, by a **parse boundary** that maps DTO → typed phase **once** and **fails fast** on an
impossible combo — instead of reconstructing the phase in every consumer. (The two sides should also *agree
on the phase's name*: if the server sends an explicit status discriminant, the client never has to re-derive
it.)

> One line: **impossible-states (types) and encapsulation (objects) are the compile-time and runtime
> versions of the same move — "don't admit an invalid state." Protect the invariant at the boundary, or
> pay for it in every reader.**

> _(Phase G: worked both-sides example — the same workflow as a TS discriminated union on the client and a
> C# aggregate (private setters + transition methods) on the server; show the anemic-bag version's cost for
> contrast.)_
>
> **TS side done (runnable):** `claims/examples/review-workflow-phases.ts` (+ `.test.ts`) — a generic
> approval workflow: phase as a discriminated union, `toReviewPhase` parse boundary (fail-fast on a
> contract-breaking combo, carries progressively-required fields onto the variant), exhaustive
> `getReviewCaseActionsState`, and the derived `requiredToAdvance` rule. Type-checks under strict; 13 tests.
> C# aggregate side + anemic-bag contrast still to write.
