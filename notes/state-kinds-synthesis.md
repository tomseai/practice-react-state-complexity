# State kinds — synthesis (CAPSTONE)

> **Status:** sections 1–5 filled 2026-06-15 (Phase G). The single "conclusion" doc that ties the
> whole project together: the **kinds** of state, **how they evolve**, **when each pays off**, **which
> states to keep separate / never mix**, and the thread under all of it — **protecting the invariant**.
>
> This is the "start here" overview; it links down into the deeper artifacts rather than
> repeating them: `claim-model.md` (domain), `impossible-states-catalog.md` (types),
> `state-modeling-patterns.md` (layering + decision tree), `async-bug-catalog.md` (async),
> `xstate-when-not-to.md` (the negative space), `angular-vs-react-state.md` (the cross-stack
> ownership view).

---

## The whole project in one principle

> **It's not four techniques — it's one principle:** make implicit state **explicit**, **shrink the
> state space**, and **enforce the invariant at the boundary every writer must pass through.**

The "techniques" below are just that principle applied on different axes:

| Application | Axis | What it does |
|---|---|---|
| **Discriminated union** | a phase within one workflow | makes the phase explicit; protects the *shape* invariant (state ⟹ its data) |
| **Parse boundary** | the wire edge | turns a loose DTO into a typed domain/read model **once** — downstream stops guessing the phase |
| **Separate the layers** | across concerns | each kind of state (transitions / authorization / derived / request / session) gets its own owner |
| **CHECK constraint / encapsulated transition** | every write | every writer (UI, webhook, migration, test seed) passes one invariant gate |
| **Strategy / table-by-type** | across workflow variants | each type/workflow gets its own finite transition matrix *(a broader transfer — extrapolated from the build, not a repo kata)* |

Two honest scopings, so the principle doesn't over-promise:

- **The owner of the invariant varies — it is not always "the compiler".** Depending on the invariant
  it's a *type*, a *DB constraint*, a *transition method*, a *guard*, a *version check*, or a *server
  boundary* (see §5's table). Each kind of invariant has its own guardian.
- **Negative tests shrink; they don't vanish.** A discriminated union removes the *shape* negatives
  (`approved` with no `approvedAt`) — those become unconstructable. The *behavioural* negatives stay and
  must still be tested (`APPROVE` from `triage`, an actor without permission, a stale `If-Match`, a
  keyless retry, an out-of-order webhook) — but they are now **finite and well-placed**, not infinite and
  scattered.

---

## 1. The kinds of state (taxonomy)

A "claim's state" is really several different kinds living at once. Name them — most confusion is
mixing them:

- **Backbone / domain status** — the one ordered lifecycle (`draft → … → closed`). A *machine*.
- **Parallel sub-states** — independent axes alongside the backbone (documents / payment /
  fraud_check / user_edit / network) — the "three clocks" (human / system / client). *Parallel
  regions.*
- **Form / draft state** — what the user is typing before it is accepted by the domain (`values`,
  dirty/touched/errors, validation). *Form state*, not the domain machine; submit/save is the boundary
  where it becomes a domain event or server write.
- **Async / request lifecycle** — the UI's view of a fetch or mutation (loading / success / error).
  Transient, its own lifecycle. *Component/reducer state* (or an invoked actor), not a domain state.
- **Server / canonical snapshot** — the authoritative saved record. The client holds a read model /
  optimistic buffer; server rules are the final authority for domain truth.
- **Transport / concurrency metadata** — version / ETag / `If-Match`, idempotency key, retry identity.
  A protocol around writes; not a domain field and not machine state.
- **Auth / session** — whether there's a valid actor at all (authenticated). A *cross-cutting layer*,
  orthogonal to the domain machine and the request lifecycle (Phase F3). Distinct from authorization:
  *authorization* asks "may THIS actor do X"; *session* asks "is anyone logged in".
- **Derived / presentation** — computed from the snapshot (`canApprove`, editable, required-now).
  *Not state* — a function of the others.
- **Authorization** — who/what may cause a transition (ABAC guards). An *input* to both the machine
  and the derived layer, not a state itself.

| Kind | Question it answers | Modeled as | In this app |
|---|---|---|---|
| **Backbone status** | what can happen next? | a machine (table → XState) | `draft → … → closed`; `claim.transitions.ts` / `claim.machine.ts` |
| **Parallel sub-states** | what's true on each independent axis? | parallel regions | documents · payment · fraud_check; machine `type: 'parallel'` |
| **Form / draft state** | what is the user editing before it is accepted? | form model / local draft | amount draft + form validity; submit/save is the boundary |
| **Request lifecycle** | what is this fetch/mutation doing? | component/reducer — **not** the domain machine | `loading/approving/error` in `claimDetailReducer.ts` (E6 option B) |
| **Server / canonical snapshot** | what is the authoritative saved record? | server/DB-owned state; client read model | 409 reconcile adopts the server's current claim (#5) |
| **Transport / concurrency metadata** | how do we deliver writes safely? | protocol metadata around requests | `ETag`/`If-Match` (#9), idempotency key (#8) |
| **Auth / session** | is there a valid actor at all? | a cross-cutting layer | `SessionProvider`; 401 → re-auth, never the claim reducer (F3 / #7) |
| **Authorization** | who/what may cause it? | guards / ABAC predicates (an *input*, not a state) | `canApprove` / `canReject` in `claim.guards.ts` |
| **Derived / presentation** | given the snapshot, what's visible / required / readonly / enabled? | a pure function of the others — **never stored** | `canApprove`, `requiredToAdvance`; compute, don't store (#4) |

**Global/shared is not a separate kind of state.** It is a scope and ownership decision: the same
fact can be component-local, feature-local, or shared app-wide. Put it in a global store only when the
fact is canonical/shared and the store is the right owner of its transitions; otherwise use the local
owner (form, service, component, actor).

## 2. How they evolve

The project's **A→E arc** — each rung justified only by pain the previous one couldn't hold:

| Rung | The move | The felt pain that forced it |
|---|---|---|
| **A — `useState`** | a separate `useState` per concern (claim, isLoading, isApproving, error…) | double-fire on double-click (#1), stuck loading flag (#2), stale async load (#3), derived state drifting (#4) — scattered booleans, no single source |
| **B — `useReducer` + typed events** | collapse the booleans into ONE state object + a discriminated **event** union (`APPROVE_REQUESTED/SUCCEEDED/FAILED`) | "several values change together; I want one event to describe one thing that happened" — and the `switch` starts to read like a machine |
| **C — manual transition table (+ guards)** | encode the `status × event` table by hand + ABAC guards | "I'm hand-rolling a state machine" — illegal transitions must be *blocked*, and the rules deserve one inspectable home (the table doubles as the test matrix) |
| **D — discriminated unions** | each variant carries exactly its state's data; exhaustive `switch` + `never` | the flat optional-field record made `2^N` impossible *shapes* representable (`approved` with no `approvedAt`) |
| **E — XState** | port the machine; parallel regions, cross-region guards, temporal events, graph / viz | hand-rolling parallel sub-states + cross-region guards got unwieldy; wanted visualization, simulation, and test-path generation |

Two independent axes evolve here:

- **Representation:** flat optional record → discriminated union — kills impossible *shapes*.
- **Transition control:** ad-hoc `setX` → events → table → machine — governs *order*.

D is **orthogonal** to A–C/E: you can introduce the union at any rung. (`state-modeling-patterns.md`
has the before/after per rung.)

## 3. When each pays off

```text
how does this state change?
│
├─ a few independent flags, no rules worth naming
│     └─► useState                                     (rung A)
│
├─ several values change together; "one event = one thing happened"
│     └─► useReducer + typed events                    (rung B)
│
├─ illegal transitions must be BLOCKED, and the rules want one inspectable home
│     └─► manual transition table (+ guards)           (rung C)
│
├─ an impossible SHAPE is representable (a field present in the wrong state)
│     └─► discriminated union + exhaustive switch       (rung D — orthogonal, add anytime)
│
└─ parallel sub-states + cross-region guards · history · temporal · spawned actors · want viz/sim
      └─► XState                                        (rung E)

orthogonal — add the moment "what's visible / required / readonly" depends on more than the status:
      └─► a derived-rules layer (a pure function)
```

**The XState tipping point (honest, from the build):** on a *single backbone* at *pure legality*,
XState is a **wash — even heavier** than the hand table (E1). It starts paying off at **parallel
sub-states + cross-region guards** (E3: `and(['canApproveAuthority', stateIn({ fraudCheck: 'cleared'
})])`), and for visualization / simulation / `@xstate/graph` test-path generation (E5). Mind its
limits too: `after` can't hold long delays and is state-scoped, not whole-entity (E4). And Phase F
cuts the other way — most async robustness lives in the **layers around** the machine
(retry/idempotency, concurrency, auth), not inside it. (`xstate-when-not-to.md`.)

## 4. What NOT to mix — keep these separate

The payoff of the whole project: knowing which question you're answering so logic lands in the right
layer instead of being re-derived ad hoc.

- **The four layers** — transitions (order) · authorization (authority) · derived rules
  (presentation) · binding (glue). Don't let a guard-stuffed reducer become a covert machine, and
  don't ask a machine to answer presentation questions.
- **Parallel region vs request actor vs derived flag** — independent stateful axis with its own
  events → region; transient/own-lifecycle → component/actor; computable from the snapshot → derived,
  not state at all. (Don't model every UI boolean as a parallel region — that re-creates `2^N` inside
  the machine.)
- **Don't store derived state** — it drifts; compute it. (`async-bug-catalog.md` #4.)
- **State vs history (snapshot vs accumulate)** — decide whether a fact is current-state or
  historical and encode it; don't smuggle history back as an optional field.
  (`state-modeling-patterns.md`.)
- **UI/request state ≠ domain machine state** — the request lifecycle (loading/error) and the domain
  backbone are different owners; keep them apart (E6 option B).
- **Auth/session ≠ domain state** — a cross-cutting concern; route it to its own layer, recover by
  reloading from the server (F3 / #7).

### Smells — the symptom that says you've mixed two kinds, and the fix

| Smell (the symptom) | What it means | The fix |
|---|---|---|
| a `switch`/reducer growing `if`-guards | it wants to be a transition table/machine | lift the rules into a table (rung C) |
| a stored `canX` that goes out of sync | derived state stored, not computed | compute it from the snapshot (#4) |
| a function whose half-body decides *which state it's in* (probing nullable fields in order) | the phase is **implicit**, not modeled | discriminated union + a parse boundary (`state-modeling-patterns.md`) |
| a `sessionExpired` flag in the domain reducer | a cross-cutting auth concern in domain state | route 401 to a session layer; reload from the server (#7) |
| `approving` / `loading` as a domain machine state | request lifecycle mixed into the domain machine | keep it in the component/reducer; the machine is the decision *oracle* (E6 option B) |
| every UI boolean as a parallel region | re-creating `2^N` inside the machine | most are *derived* from the snapshot, not state |
| an optional field whose presence "depends on the status" | a **conditional** invariant left as a plain nullable | encode `status ⟹ required` (variant / CHECK), gate the transition, derive "required now" |
| tests seeded by hand-writing a DB row into a later state | the fixture bypassed the invariant boundary → false pass/fail | seed via the real transitions, or a CHECK constraint that rejects the impossible seed |

The thread: each smell is **two kinds of state mixed**, or **an invariant left unprotected**. Name the
kind (§1), put it in its layer (§4), and protect the invariant where every writer passes (§5).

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

**A client store or machine owns UI consistency, not domain truth.** However rigorous the client
`claimMachine` is, it only guarantees the UI never *offers* an illegal move — it does **not** guarantee the
claim was *legally* approved, that the actor *may* approve, or that the server doesn't hold a newer version.
For a domain invariant the client is a **projection / optimistic buffer**, not the owner; the server (and
below it, the DB) is. Two elegant illusions hide this:

- *"a dispatched action = ownership"* — a `setClaimStatus('approved')` reducer just **records a verdict the
  caller already made**; the owner decided nothing (it's global mutation with ceremony). `dispatch` is
  necessary but not sufficient for real ownership.
- *"a pretty client machine = domain truth"* — the nicer the machine, the more you trust it; but it still
  only enforces *its own* UI consistency. (Phase F is the proof: the running machine is client-only, the
  client is a stale snapshot, and authority lives at the server boundary — #5 / #6 / #7.)

So the sharpest version of "who owns the invariant?" is **"which layer is the *last* place this error must
still be stopped?"** — usually the server, with the DB constraint as the final backstop. (Cross-stack
treatment in `angular-vs-react-state.md`.)

> One line: **impossible-states (types) and encapsulation (objects) are the compile-time and runtime
> versions of the same move — "don't admit an invalid state." Protect the invariant at the boundary, or
> pay for it in every reader.**

**Worked example (TS side, runnable):** `claims/examples/review-workflow-phases.ts` (+ `.test.ts`) — a
generic approval workflow: phase as a discriminated union, `toReviewPhase` parse boundary (fail-fast on a
contract-breaking combo, carries progressively-required fields onto the variant), exhaustive
`getReviewCaseActionsState`, and the derived `requiredToAdvance` rule. Type-checks under strict; 13 tests.
(A C# aggregate side + an anemic-bag contrast would round out the both-sides picture, but the principle is
already shown.)
