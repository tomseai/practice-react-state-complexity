# Angular vs React State Notes

Cross-stack reference for translating this project's React state-modeling lessons into an
Angular mental model. Operational, not a framework-war essay.

Related:

- `state-kinds-synthesis.md` - the project-level state taxonomy.
- `state-modeling-patterns.md` - escalation ladder and derived-rules boundary.
- `xstate-when-not-to.md` - when a machine is the wrong tool.
- `async-bug-catalog.md` - async and authority failures.

---

## Translation table

| React / project concept | Angular equivalent | Notes |
|---|---|---|
| `useState` | component field / signal | Best for local, short-lived UI facts. |
| `useReducer` | reducer-style service, ComponentStore, SignalStore, NGXS/NgRx reducer | Best when one event changes several values together. |
| derived render value | `computed`, selector, getter over signals | Compute it; do not mirror it as state. |
| `useEffect` request lifecycle | service method + RxJS/effect/interceptor | Keep request lifecycle separate from domain state. |
| React Hook Form state | Angular `FormGroup` / `NgForm` | Form model aggregates values, dirty/touched, validity, errors. |
| manual transition table | pure domain table/service | Framework-independent; easiest to test. |
| XState actor/machine | XState actor, or explicit workflow service | Best for legal/illegal transitions and protocols. |
| context/provider | route/component provider, injection token, root service | Scope matters more than mechanism. |
| global store | NgRx/NGXS root or feature slice | Use for shared canonical facts, not all state. |

---

## NgRx vs React `useReducer` + side effects

NgRx is conceptually close to:

```text
typed events -> pure reducer -> new state
effects      -> async / external world
selectors    -> derived projections
```

That maps well to this project's Phase B/C arc:

- Phase B `useReducer` = explicit events + one state object.
- Phase C transition table = reducer logic lifted into inspectable domain data.
- Effects/API calls stay outside the pure state transition.

NgRx pays off when it owns **shared canonical app state**:

- normalized entities used by multiple features/routes;
- current actor / permissions;
- server-loaded canonical snapshots;
- cross-feature async flows;
- meaningful business events worth auditing;
- selectors reused by many screens.

NgRx is usually too expensive for:

- one component's toggle/dropdown/tab;
- form draft values;
- `dirty` / `touched` / validation errors;
- a spinner for one request;
- derived booleans like `canApprove` when they can be computed.

### Dispatch is not sufficient message passing

`dispatch` only helps if the action is a **message to an owner that decides**. If the caller has
already decided the final value, the reducer is just a remote setter.

Good for domain invariants:

```ts
claimApproved({ claimId, approvedBy, approvedAt })
paymentWebhookReceived({ claimId, paymentId })
sessionExpired()
```

Weak for domain invariants:

```ts
setClaimStatus({ status: 'approved' })
patchClaim({ approvedAt: undefined })
setCanApprove({ value: true })
```

The weak form moves invariant ownership to the caller. The store still has ceremony, but no real
authority.

Boundary: `setX` is not always wrong. For trivial UI state with no invariant to protect, a setter is
honest and cheaper:

```ts
setSidebarCollapsed(true)
setActiveTab('details')
toggleDarkMode()
```

Use semantic events in proportion to the invariant they protect.

---

## NGXS vs NgRx

NGXS generally has less indirection than NgRx:

```text
NgRx:
component -> action -> effect -> success/failure action -> reducer -> selector -> component

NGXS:
component -> action -> @Action method -> patchState / dispatch
```

That can be a real ergonomic win for medium-sized feature stores. A state class colocates state
shape, defaults, action handlers, and selectors more naturally than the classic NgRx file split.

Tradeoff:

- NgRx gives stronger separation and more explicit event/effect/reducer boundaries.
- NGXS is simpler to navigate but makes it easier to mix side effects, state transitions, and
  service-method thinking inside one action handler.

NGXS reduces indirection; it does not change the ownership rule. It is still a store. Do not put
form internals, one-screen toggles, or derived flags into it just because it is easy.

---

## ComponentStore, SignalStore, services, and signals

Feature state does not automatically mean NgRx state.

Use the smallest owner with the right lifetime:

```text
Component state / signal
  one component; no shared lifecycle

Angular FormGroup / NgForm
  field values, validation, dirty/touched/submitted

Feature service with private signals/RxJS
  one route or feature area; several cooperating components

ComponentStore / SignalStore
  feature-local store with async methods, computed selectors, and clear lifecycle

NgRx / NGXS
  shared canonical state across routes/features; app-level protocols
```

Important Angular scoping point:

```ts
@Injectable({ providedIn: 'root' })
export class ClaimDraftService {}
```

This is an app-wide singleton. If the state should live with a route/screen, provide it closer:

```ts
@Component({
  providers: [ClaimDraftService],
})
export class ClaimDetailPage {}
```

or use route-level providers. A service is only "local" if its provider scope is local.

Signals fit this project well:

- `signal` for local writable state;
- `computed` for derived rules;
- `effect` for framework-level side effects, not domain transitions;
- private writable signal + public readonly/computed values for encapsulation.

Pattern:

```ts
private readonly claim = signal<Claim | null>(null);
readonly canApprove = computed(() => {
  const c = this.claim();
  return c !== null && canPerform(this.actor(), c, 'APPROVE');
});
```

Do not store `canApprove` separately if it is a pure function of claim + actor + request state.

---

## Angular forms: one API, several state kinds

`NgForm` / `FormGroup` colocates several facts:

```text
value
valid / invalid / pending / disabled
dirty / pristine
touched / untouched
submitted
errors
```

That is convenient API aggregation, not one clean lifecycle state machine.

Model it as separate axes:

```text
values       -> what the user is typing
validation   -> valid / invalid / pending + errors
interaction  -> dirty/pristine, touched/untouched, submitted
request      -> saving/submitting/error
domain       -> what the claim means in the workflow
```

Do not put every keystroke into the domain machine or global store. Submit/save is the semantic
boundary:

```text
user types                  -> form state
form dirty/invalid          -> form state + validation
Save clicked                -> request lifecycle
server accepts information  -> domain event / canonical snapshot reload
```

Validity is normally a guard/derived fact, not a form lifecycle phase:

```text
form lifecycle: pristine -> dirty -> submitting -> saved / submit_error
validation:     values + validators -> valid / invalid / pending
```

Async validation can have its own mini-lifecycle (`idle -> checking -> valid/invalid/error`), but
that is a validation process, not the whole form's domain state.

---

## Derived rules in Angular

Derived rules answer:

```text
given the current snapshot, what is visible / required / readonly / enabled?
```

Angular implementation options:

- `computed` over signals;
- memoized selector;
- pure function used by a component/service;
- form policy object derived from claim + actor + form/request state.

Example:

```ts
export function deriveClaimFormPolicy(claim: Claim, actor: Actor): ClaimFormPolicy {
  return {
    editable: claim.status === 'draft' || claim.status === 'needs_info',
    canApprove: canPerform(actor, claim, 'APPROVE'),
    requiredNow: claim.status === 'needs_info' ? ['requestedInfo'] : [],
  };
}
```

Do not mirror this into mutable state unless the computation is genuinely a separate source of
truth. Storing derived values creates drift.

---

## Global state: scope is not the problem, ownership is

The bad case is not "globally readable". The bad case is:

```text
mutable + globally reachable + no single owner of transitions/invariants
```

Classic global mutable state breaks local reasoning because any reader may depend on changes made
elsewhere, at another time, by an unknown writer.

Acceptable shared state passes these tests:

1. Is it immutable/read-only? If yes, usually fine.
2. If mutable, is there exactly one owner of transition logic?
3. Do writes go through an explicit interface: action, method, command, actor event?
4. Are invariants enforced where every writer must pass?
5. Is its lifetime intentionally app-wide or feature-wide?

This is why Redux/NgRx can be legitimate despite looking global:

```text
classic global: state.user = user
store:          dispatch(userLoggedIn({ user }))
```

The second form is message passing only if the reducer/effect/store owns the decision and preserves
the invariant. If actions degrade into `setX` over domain invariants, the store becomes global
mutable state with ceremony.

---

## XState vs NgRx/NGXS

Different question, different owner:

```text
NgRx/NGXS:
  Where is shared canonical state stored and projected?

XState:
  What process are we in, and which event is legal next?
```

Use a machine for:

- workflow status transitions;
- connection lifecycle;
- upload/payment/retry protocols;
- parallel sub-states with cross-region guards;
- `.can(event)` as a legality oracle;
- visualization and path generation.

Do not use a machine as a general entity cache or form store.

Also: a client machine owns UI consistency, not server truth. For domain-critical invariants, the
server must enforce the same rule. The client is a projection / optimistic buffer.

Layering:

```text
client derived rule   -> button enabled / field required now
client machine        -> do not offer illegal local transition
server application    -> authoritative transition and permission check
database              -> final structural/integrity constraints where possible
```

---

## Practical selection rules

Use **component state / signal** when:

- the state is local;
- losing it on destroy is fine;
- there is no invariant beyond "store this value".

Use **Angular form state** when:

- the state is input values, touched/dirty/errors, validation, submitted.

Use **feature service / signals / ComponentStore / SignalStore** when:

- a route/feature has several cooperating components;
- the lifetime is feature-local;
- NgRx would add ceremony without cross-feature value.

Use **NgRx/NGXS** when:

- the state is shared canonical app data;
- multiple features read/write the same entities;
- actions are meaningful business events;
- selectors are reused;
- effects coordinate app-level async flows.

Use **XState** when:

- illegal transitions matter;
- ordering matters;
- parallel regions or cross-region guards matter;
- the process/protocol needs visualization, simulation, or generated paths.

Use **server/DB constraints** when:

- the invariant is authoritative domain truth;
- concurrency matters;
- a malicious/stale client must not be able to violate it.

One-line rule:

```text
first identify the invariant and its owner; only then choose the state mechanism
```
