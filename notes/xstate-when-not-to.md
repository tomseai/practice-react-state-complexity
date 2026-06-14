# xstate-when-not-to.md — SEED (refined in Phase G)

> **Status:** early seed, captured 2026-06-01 from a discussion of recent @DavidKPiano
> (XState author) tweets. This is *not* the finished artifact — it is raw material so the
> insights aren't lost. Phase G turns this into honest "when XState is overkill" reference
> with before/after examples and repro-backed claims.
>
> Related: `state-modeling-patterns.md` (the decision tree) and `claim.guards.ts` (Phase C/D).

---

## The core distinction: store vs machine

The XState team now ships **two** tools with the same event-driven philosophy. Picking the
wrong one is the most common "XState was overkill / not enough" mistake.

| | `@xstate/store` (`createStore`) | XState (`createMachine` / `setup`) |
|---|---|---|
| Shape | a **store**: `context` (data) + `on` event handlers that return new context | a **statechart**: explicit finite states + transitions |
| Has finite states? | No — just context that events mutate | Yes — `draft`, `under_review`, … are first-class |
| Has guards/parallel/hierarchy/history? | minimal | full |
| Has actors/spawned children? | no (atoms/derived only) | yes |
| Use when | "most everyday state": global/local stores, atomic/derived state, simple event-driven updates | the *order of states matters*, illegal transitions must be blocked, parallel sub-states, long-running flows |
| Mental model | "Zustand, but you `send` events instead of mutating" | "a diagram you can run" |

**Rule of thumb (David's own framing):** *use `@xstate/store` for most state management;
reach for full XState only for anything genuinely complex.*

### Applied to this project (claims)

- **Primary claim status** (`draft → submitted → triage → … → closed/reopened`): order
  matters, transitions must be guarded, there are parallel sub-states and time-based edges.
  → **full XState machine** is the right tool. This is the "complex" case. (Phase E.)
- **Local UI state** around a claim (which panel is open, draft form buffer, an optimistic
  flag): no finite-state graph needed. → a `@xstate/store` (or plain `useReducer`) is enough;
  a full machine here would be ceremony.

The lesson for the negative-space doc: *XState (the machine) is overkill the moment there is
no meaningful "state X cannot follow state Y" rule.* If every event is legal from every state,
you don't have a machine — you have a store.

---

## Recurring themes from the tweets (each maps onto a project phase)

These are not new ideas to learn separately — they are the SAME principles this project
teaches, packaged into a library API. The payoff: after Phases C–D, these tweets read as
"oh, I already know this."

### 1. `.can(event)` — ask before you act

`store.can(event)` / machine guards answer *"is this event allowed right now?"* **before**
sending it. Kills duplicated ad-hoc button-disabling logic.

→ This is exactly our **guards** (`canApprove`, `canReject`) from Phase C/D. The anti-pattern
it replaces: scattered `if (status === 'X' && !field) ...` checks. The legality of a
transition should be a single query against the model, not re-derived at every call site.

**Two granularities of "is this allowed?"** — keep them distinct (see
`state-modeling-patterns.md`):

- `.can(event)` answers it at the **event level**: *may this transition fire right now?* →
  enable/disable a whole action (the Approve button).
- a **derived-rules layer** answers it at the **field level**: *given the current snapshot,
  what should be visible / required / readonly?* → drives form rendering, not transitions.

`.can()` covers the first cheaply. The second is a separate concern the store/machine does not
do for you; don't stretch `.can()` to answer field-level presentation questions.

### 2. Schema-typed events (Zod / any Standard Schema)

Define events, context, and emitted events with a schema → strong types + optional runtime
validation + readable metadata. → our Phase B typed event union + Zod (already in the stack
for forms). "Readable metadata" is the bridge to theme 3.

### 3. Event-driven state is agent-friendly

> "Transitions + schemas become tool calls automatically. The agent doesn't mutate state; it
> sends events the app already understands."

- Event + its schema = a ready-made **tool definition** for an LLM. No separate agent API.
- `.can()` lets the agent know what is legal *before* attempting it → fewer invalid actions.
- "Keep deterministic what should be deterministic." The LLM *chooses* events; the machine
  *enforces* the transition rules. Agent proposes, machine disposes.

Why this matters here: it reframes the whole project. Making impossible states
unrepresentable and transitions explicit isn't just defensive hygiene — it's what makes the
app drivable by an agent without it being able to corrupt state.

### 4. Workflows / state as a *data structure*, not imperative code

> "Workflows as a data structure are underrated. You can annotate, analyze, visualize, diff,
> simulate, generate UI… `await step(...)` is nice for authoring but not always the best way
> to represent them. Declarative workflows can be interpreted anywhere."

When logic is declarative data (a machine config) rather than imperative control flow, you
get tooling for free: Stately Studio visualization (Phase E), diffing, simulation, even
UI generation. Imperative `if/await` code gives you none of that.

### 5. Gherkin ≡ FSM (Uncle Bob repost David boosted)

Given/When/Then maps exactly onto a transition: *Given state X, When event Y, Then state Z.*
Gherkin is a language for specifying finite state machines. → our Phase F Playwright
scenarios are literally given/when/then assertions over the claim machine.

### 6. Built-in extensions (store)

`@xstate/store` ships undo/redo, persistence, reset, validation without extra packages. Noted
for the decision matrix: if you need those off-the-shelf, the store buys them cheaply; rolling
them by hand on a manual reducer is the Phase C pain we're meant to feel.

---

## Feature limits found in practice (Phase E)

Not "XState is overkill" but "this specific XState feature does not fit the requirement" — the
honest negative space, discovered while building (§5 auto-archive as `after` delayed transitions).

### A. `after` (delayed transitions) can't hold long, real-world delays

`after` schedules on the actor's clock, which by default is `setTimeout`. `setTimeout` caps at a
**32-bit signed int of milliseconds (~24.8 days)**; anything larger overflows and is clamped to
`1ms` — so it fires **almost immediately**. The claim's §5 rule is **90 days**
(`90*24*60*60*1000 = 7_776_000_000`), well past the cap. Node even warns:
`TimeoutOverflowWarning: 7776000000 does not fit into a 32-bit signed integer. Timeout duration
was set to 1.`

- **Consequence:** a literal `after: { '90-days': … }` is silently broken on a real clock — the
  claim auto-archives at once, not in 90 days.
- **What to do instead:** long timeouts belong to a **persisted deadline + a periodic checker**
  (a scheduled job / cron, or a "compute `expiresAt`, re-evaluate on next interaction or on a
  timer tick") — not an in-process `setTimeout`. `after` is right for short, interaction-scale
  delays (debounce, retry backoff, a few seconds/minutes), not days.
- **Deeper reason (not just the overflow):** a machine *instance* is not a durable 90-day timer —
  the process restarts/deploys long before then. Even if `setTimeout` could hold 90 days, you
  wouldn't keep it in-process. So this project models §5 as a **system event** (`EXPIRE`) the
  machine *reacts* to — fired by an external checker, exactly like `MARK_PAID` is fired by the
  payment webhook. The machine owns the transition rule (`non-terminal + EXPIRE → closed`); an
  outside "clock authority" owns *when*. (`claim.machine.ts`, E4.)
- **Testing note:** verify the *logic* with XState's `SimulatedClock` (`createActor(machine, {
  clock })` + `clock.increment(ms)`), which doesn't use `setTimeout`, so it isn't subject to the
  overflow. That separates "is the transition modelled correctly?" (yes) from "can a real clock
  deliver this delay?" (no).

### B. `after` is state-scoped, not whole-entity-scoped

`after` measures time since the **state node was entered**, and resets only on re-entry of that
node. The §5 rule is "no activity for 90 days" where *activity = any status OR any sub-state
change*. With parallel regions, a `documents`/`payment`/`fraud_check` event does **not** re-enter
the backbone state, so it does **not** reset the backbone's `after` (proven by a test: `UPLOAD`
during a `draft` does not extend its auto-archive). Modelling true whole-entity inactivity needs a
dedicated **inactivity-timer reset on every event** (an actor/region that all events ping), not a
per-state `after`. Per-state `after` is simpler and often good enough — but know which one the
requirement actually asks for.

## TODO for Phase G

- [ ] Replace these claims with before/after code + a repro test for each.
- [ ] Add an explicit decision flowchart: plain state → `useReducer` → `@xstate/store` → XState machine.
- [ ] Write the honest "I reached for XState and regretted it" cases (the actual negative space).
- [ ] Cross-link finalized version from `state-modeling-patterns.md`.
