# xstate-when-not-to.md — when XState is overkill (the negative space)

> **Status:** finished artifact (consolidated Phase G, 2026-06-15). The honest counterpart to the
> decision tree in `state-modeling-patterns.md`: not "how to use XState" but **when not to**, and where
> it stops helping. Claims here are backed by the Phase E/F build, not theory.
>
> Related: `state-modeling-patterns.md` (the escalation ladder), `state-kinds-synthesis.md` §3 (the
> tipping point), `async-bug-catalog.md` (the layers XState doesn't cover).

---

## TL;DR

- **No "state X can't follow state Y" rule? You don't have a machine — you have a store.** If every
  event is legal from every state, a machine is ceremony. Use `useReducer` / `@xstate/store`.
- **Even when you do have a backbone, XState may not earn its keep yet.** At *pure legality on a single
  backbone* it's a **wash — even heavier** than a hand-written transition table (measured, E1). It pays
  off at **parallel sub-states + cross-region guards**, visualization/simulation, and graph-based
  test generation (E3/E5) — not before.
- **The machine has a boundary.** Most production robustness lives in the **layers around** it —
  request lifecycle, concurrency, auth — which XState does not address (Phase F). Reaching for it to
  fix async chaos is a category error.

---

## 1. Store vs machine — the most common mistake

The XState team ships **two** tools with the same event-driven philosophy. Picking the wrong one is
the usual "XState was overkill / not enough" mistake.

| | `@xstate/store` (`createStore`) | XState (`createMachine` / `setup`) |
|---|---|---|
| Shape | a **store**: `context` (data) + `on` handlers returning new context | a **statechart**: explicit finite states + transitions |
| Finite states? | No — context that events mutate | Yes — `draft`, `under_review`, … are first-class |
| Guards / parallel / hierarchy / history? | minimal | full |
| Actors / spawned children? | no (atoms/derived only) | yes |
| Use when | "most everyday state": stores, atomic/derived state, simple event-driven updates | the *order of states matters*, illegal transitions must be blocked, parallel sub-states, long flows |
| Mental model | "Zustand, but you `send` events" | "a diagram you can run" |

**Rule of thumb (the author's own framing):** use `@xstate/store` for most state management; reach for
full XState only for genuinely complex flows.

**The one-line test:** *is there a meaningful "state X cannot follow state Y" rule?* No → store/reducer.
Yes → maybe a machine (but see §2 — having a backbone is necessary, not sufficient).

---

## 2. When the machine is overkill — the negative space

Honest "don't reach for it" cases, each from the build:

1. **No ordering rule** → a store or `useReducer`. A machine with no illegal transitions is all
   ceremony, no payoff.

2. **A single backbone at pure legality** → a hand-written `status × event` table is a **wash with
   XState, and lighter** (E1). The faithful-port test showed the machine reproduces the table exactly —
   same rules, more setup (`setup`/`createMachine`, actor scope to even call `transition`). XState
   starts winning only when you add what a table can't cheaply express: **parallel regions, cross-region
   guards** (E3: `and(['canApproveAuthority', stateIn({ fraudCheck: 'cleared' })])`), visualization, and
   `@xstate/graph` path generation (E5). If you have none of those, the table is the honest choice.

3. **The hard part is the layers *around* the machine** → XState won't help. Phase F's bugs all lived
   outside the transition graph:
   - retry / idempotency on a lost response (#8) — *request lifecycle*,
   - stale-write / optimistic concurrency (#9) — *transport / versioning*,
   - session expiry mid-transition (#7) — *cross-cutting auth*,
   - out-of-order webhook (#6) — *ingestion boundary* (the machine isn't ambient: every door — UI,
     webhook, cron — must pass the same rules; the running machine is client-only, only the *rules*
     are shared).

   A correct machine is **necessary but not sufficient**. Expecting XState to deliver async robustness
   is reaching for the wrong tool.

4. **Presentation questions** ("what's visible / required / readonly") → a **derived-rules layer**, not
   the machine. `.can(event)` answers *event-level* legality (enable the Approve button); it does **not**
   answer *field-level* presentation. Don't stretch it to do so (see §5.1).

5. **Long, real-world delays** → not `after`; a persisted deadline + an external event (§4-A).

6. **Whole-entity inactivity / "any activity resets the timer"** → not a per-state `after` (§4-B).

### When it *does* pay off (the positive boundary, for balance)

Parallel sub-states + cross-region guards · history states · visualization & simulation (Stately Studio)
· `@xstate/graph` test-path generation · agent-drivable (events + schemas = tool calls, `.can()` filters
illegal ones). If you need two or more of these, the machine earns its weight.

---

## 3. Themes from the XState author's posts (the same principles, packaged)

These are not new ideas to learn — they are what this project teaches, behind a library API. After
Phases C–F they read as "I already know this."

- **`.can(event)` — ask before you act.** A single legality query against the model, replacing scattered
  `if (status === 'X' && !field)` checks (= our `canApprove`/`canReject`). **Two granularities, kept
  distinct:** `.can()` at the *event level* (may this transition fire? → enable a button); a
  *derived-rules layer* at the *field level* (what's visible/required/readonly? → render a form). `.can()`
  does the first cheaply; it does not do the second.
- **Schema-typed events** (Zod / Standard Schema) → our Phase B typed event union; strong types + optional
  runtime validation + readable metadata.
- **Event-driven state is agent-friendly** — an event + its schema is a ready-made LLM tool; `.can()` lets
  the agent see what's legal before trying; the LLM *proposes* events, the machine *enforces* the rules.
  Making impossible states unrepresentable is what makes the app safely agent-drivable.
- **Workflows as a data structure** (not imperative `if/await`) → annotate, diff, visualize, simulate,
  generate UI for free. Imperative control flow gives none of that.
- **Gherkin ≡ FSM** — Given/When/Then *is* `Given state X, When event Y, Then state Z`. Our Phase F
  Playwright scenarios are given/when/then assertions over the claim machine.
- **Built-in store extensions** — `@xstate/store` ships undo/redo, persistence, reset, validation. If you
  need those off the shelf, the store buys them cheaply; hand-rolling them on a manual reducer is the
  Phase C pain.

---

## 4. Feature limits found in practice (Phase E)

Not "XState is overkill" but "this specific feature doesn't fit the requirement" — discovered while
building §5 auto-archive.

### A. `after` (delayed transitions) can't hold long, real-world delays

`after` schedules on the actor's clock, by default `setTimeout` — which caps at a **32-bit signed int of
milliseconds (~24.8 days)**. Anything larger overflows and is clamped to **1 ms**, firing almost
immediately. The §5 rule is **90 days** (`7_776_000_000` ms); Node warns `TimeoutOverflowWarning: …
Timeout duration was set to 1.`

- **Consequence:** a literal `after: { '90-days': … }` is silently broken on a real clock — it
  auto-archives at once, not in 90 days.
- **Deeper reason (beyond the overflow):** a machine *instance* is not a durable 90-day timer — the
  process restarts/deploys long before then. So this project models §5 as a **system event** (`EXPIRE`)
  the machine *reacts* to, fired by an external checker — exactly like `MARK_PAID` from the payment
  webhook. The machine owns the *rule* (`non-terminal + EXPIRE → closed`); an outside "clock authority"
  owns *when*. (`claim.machine.ts`, E4.)
- **`after` is right for** short, interaction-scale delays (debounce, retry backoff, seconds/minutes) —
  not days.
- **Testing note:** verify the *logic* with `SimulatedClock` (no `setTimeout`, immune to the overflow);
  that separates "is the transition modelled right?" (yes) from "can a real clock deliver this delay?" (no).

### B. `after` is state-scoped, not whole-entity-scoped

`after` measures time since the **state node was entered**, resetting only on re-entry of that node. The
§5 rule is "no activity for 90 days" where *activity = any status OR any sub-state change*. With parallel
regions, a `documents`/`payment` event does **not** re-enter the backbone node, so it does **not** reset
the backbone's `after` (proven: `UPLOAD` during `draft` doesn't extend its auto-archive). True
whole-entity inactivity needs a dedicated **timer reset on every event** (a region all events ping), not a
per-state `after`. Per-state `after` is simpler and often good enough — but know which the requirement asks
for.

---

## Cross-links

- The escalation ladder and the smells that precede XState: `state-modeling-patterns.md`.
- The tipping point in the synthesis view: `state-kinds-synthesis.md` §3.
- The layers XState does *not* cover, with repros: `async-bug-catalog.md` (#6–#9).
