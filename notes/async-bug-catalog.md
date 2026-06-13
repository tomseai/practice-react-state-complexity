# Async bug catalog

> Primary artifact. Transferable async-state bugs — race, retry, rollback, conflict, expiry —
> each with a minimal repro, root cause, fix pattern, and a prevention rule. Every entry must pass
> the **transferability test**: useful to a developer hitting this bug in a different project,
> without context from this codebase.
>
> Per the project's learning protocol, the **Prevention** line is written by the user in their own
> words. The rest (symptom, root cause, repro, fix) is drafted by the agent.

---

## #1 — Double-click double-fire on a slow action

- **Context:** a button triggers an async mutation that takes a while (here: approve, 2s MSW delay).
- **Symptom:** rapid clicks fire the mutation more than once (3 clicks → 3 `POST …/approve`). The
  transition runs multiple times; with a server that isn't idempotent this means duplicate effects.
- **Repro:** `claims/e2e/approve-double-fire.spec.ts` — dispatches two clicks in a single task and
  asserts exactly one request fires.
- **Why the obvious fixes are NOT enough:**
  - `disabled={isApproving}` — `disabled` is applied on the *next render*, after `setState` commits.
    A rapid double-click (two clicks in one task) lands *before* React re-renders, so both go through.
  - `if (isApproving) return;` in the handler — the second click runs inside the same render's
    closure, where `isApproving` is still the stale `false`. State reads in a handler are snapshots.
  - Both guards depend on a render that hasn't happened yet, so neither stops a same-task double-click.
- **Fix pattern:** guard the *action* with a **synchronous ref**, checked-and-set before the await
  and released in `finally`:
  ```ts
  const inFlight = useRef(false);
  const run = () => {
    if (inFlight.current) return;     // synchronous — the 2nd click sees it immediately
    inFlight.current = true;
    doAsync().finally(() => { inFlight.current = false; });
  };
  ```
  Keep `disabled={isApproving}` as well — it is the right **UX** (the button visibly locks), it just
  isn't a **correctness** guarantee on its own.
- **Transferable note:** applies to any submit/mutate trigger that can be clicked faster than a
  render (form submit, retry, "pay", navigation). The same shape recurs server-side as idempotency
  keys, and in Phase E as a state machine that simply doesn't accept `APPROVE` again until the
  in-flight state resolves — the machine *is* the guard.
- **Prevention:** render-bound state (`disabled`, `isApproving`) only updates on the next render,
  so a same-task double-click slips past it. Guard a slow action with a synchronous `useRef` flag —
  check-and-set before the `await`, release in `finally` — and keep `disabled` purely for UX.

---

## #2 — Loading flag stuck on the error path

- **Context:** an async action sets a loading flag on start (`setIsApproving(true)`) and clears it
  when finished.
- **Symptom:** when the request *fails*, the flag is never cleared — the UI stays in the loading
  state forever (`⏳ Approving…` persists, the button stays disabled), even though the action is over.
- **Repro:** `claims/e2e/approve-error.spec.ts` — `CLM-5500`'s approve always 500s; assert the error
  shows and the button is usable again afterwards.
- **Root cause:** the reset (`setIsApproving(false)`) lived only on the success path (`.then`). The
  `.catch` set the error message but forgot to clear the flag — two teardown spots, one forgotten.
- **Fix pattern:** clear teardown state in `.finally` (or `try/finally`) so it runs on success AND
  failure:
  ```ts
  doAsync()
    .then(applyResult)
    .catch(setError)
    .finally(() => { setIsApproving(false); });   // always runs
  ```
- **Transferable note:** any loading / disabled / spinner flag. "Always runs" cleanup belongs in
  `finally`, next to other releases (e.g. the in-flight ref from #1 lives there too). If you reset
  in `.then`, every new error path is a chance to forget.
- **Prevention:** clear teardown state (e.g. `isApproving`) in `finally`, not on the success path —
  otherwise a failed request leaves the flag set and the UI stuck loading. `finally` runs on success
  and error alike.

---

## #4 — Derived state stored in `useState` drifts

- **Context:** a value fully determined by other state (here `canApprove`, derived from
  `claim.status`) is kept in its own `useState` and synced by hand.
- **Symptom:** after a transition changes the source (approve → status `approved`), the stored value
  is stale — the Approve button stays enabled and a re-approve is possible. The UI contradicts the data.
- **Repro:** `claims/e2e/approve-drift.spec.ts` — approve, then assert the button is disabled.
- **Root cause:** storing derived state creates a **second source of truth** that must be re-synced
  on *every* change of the real source. Miss one path and it drifts. A spot-patch
  (`setCanApprove(false)` on approve) only covers that one path; reject / reopen / refetch would each
  need their own setter — whack-a-mole.
- **Fix pattern:** don't store it — compute during render:
  ```ts
  const canApprove = claim?.status === 'under_review' && !isApproving;
  ```
  The component re-runs every render, so the value is always fresh. Reach for `useMemo` only if the
  computation is genuinely expensive.
- **Transferable note:** the "derived rules — what's true *now*" layer (see
  `state-modeling-patterns.md`), distinct from machine state. Applies to any computed flag/total/
  filtered list (`isValid`, `canX`, `subtotal`). Rule of thumb: if you can compute it from existing
  state, it is not state.
- **Prevention:** don't keep derived values (`canApprove` from `claim.status`) in `useState` —
  compute them during render as a plain `const`. Stored derived state must be manually re-synced on
  every change of its source and will eventually drift; a computed value always has a single source
  of truth.
