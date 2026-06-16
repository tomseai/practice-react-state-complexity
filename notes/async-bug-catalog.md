# Async bug catalog

> Primary artifact. Transferable async-state bugs — race, retry, rollback, conflict, expiry —
> each with a minimal repro, root cause, fix pattern, and a prevention rule. Every entry must pass
> the **transferability test**: useful to a developer hitting this bug in a different project,
> without context from this codebase.
>
> Per the project's learning protocol, the **Prevention** line is written by the user in their own
> words. The rest (symptom, root cause, repro, fix) is drafted by the agent.
>
> Related: `state-kinds-synthesis.md` for the state ownership taxonomy behind #7 (auth/session)
> and #9 (transport/concurrency metadata).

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

## #3 — Stale async result overwrites a newer one (load race)

- **Context:** an effect fires an async request keyed on some input (`selectedId`, a route param, a
  search query) and that input can change before the request resolves.
- **Symptom:** a slower *earlier* request resolves *after* a newer one and overwrites it — the UI
  shows data that doesn't match the current selection ("last response wins" instead of "last request
  wins"). The degenerate case is a `setState` on an already-unmounted component.
- **Repro:** `claims/e2e/stale-load-race.spec.ts` + the `/gallery/stale-load-race` panel — select the
  slow claim, then immediately the fast one; the stale slow result clobbers the fast one ~2s later.
- **Stack note (important):** the `/claims/[id]` *route* page does NOT show this via navigation —
  Next App Router **remounts** the page on a param change, so the stale result lands on a dead
  instance and is silently ignored (React 19 also dropped the "setState on unmounted" warning). The
  visible, testable form needs a component that **stays mounted** while its target changes
  (master-detail / search-as-you-type). Add the cleanup anyway: it's correct and saves a request.
- **Fix pattern:** in the effect, either **cancel** the request on cleanup (`AbortController`) or
  **ignore** a superseded result (an `active` flag):
  ```ts
  // cancel (also frees the network)
  useEffect(() => {
    const c = new AbortController();
    load(id, c.signal).then(setData).catch(() => {});
    return () => c.abort();
  }, [id]);

  // or ignore (simpler when the request isn't cancellable)
  useEffect(() => {
    let active = true;
    load(id).then((d) => { if (active) setData(d); });
    return () => { active = false; };
  }, [id]);
  ```
- **Transferable note:** every keyed async-in-effect — autocomplete, tabs, pagination, a detail
  panel driven by a selection. Don't conflate "the request came back" with "the request I still want
  came back."
- **Prevention:** apply an async result to state only if it's still current. When an effect re-fires
  (or the component unmounts) before the request resolves, cancel it (`AbortController`) or ignore its
  result (an `active` flag in cleanup) — otherwise a slower earlier response overwrites a newer one
  (last-response-wins instead of last-request-wins).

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

---

## #5 — Concurrent edit: an optimistic action the server rejects (409, optimism vs authority)

- **Context:** a client acts on a **loaded snapshot** (here: approve), gated by a local guard. But
  the server is the **authority** for the shared record and may have changed since the load (another
  user/process edited it).
- **Symptom:** another reviewer changes the claim after you loaded it; your approve `POST` returns
  **409 Conflict**. The UI shows a generic error and **stays on the stale view** (still
  `under_review`), with Approve still offered — so a re-approve just conflicts again. The screen
  contradicts the server.
- **Repro:** `claims/e2e/approve-concurrent-edit.spec.ts` + fixture `CLM-7700` — its approve returns
  409 with the claim's **current** state (bumped to `needs_info`) in the body; assert the view
  reconciles to `needs_info` and Approve is disabled.
- **Root cause:** two things. (1) The local guard validates against a **stale snapshot**; it is
  necessary but **not sufficient** — only the server can confirm against the current state
  (*optimism vs authority*). (2) The 409 response **body** (the server's current state) was thrown
  away by a generic `if (!res.ok) throw` — and 409 (conflict) was conflated with 500 (a retryable
  error), so the client had nothing to reconcile with.
- **Fix pattern:** distinguish the conflict from a plain failure and **reconcile**:
  ```ts
  // api boundary: carry the server's current state on a 409, don't discard it
  if (res.status === 409) throw new ClaimConflictError(await res.json());
  // handler: yield to authority — adopt the server's claim, surface why, re-gate
  catch (e) {
    if (e instanceof ClaimConflictError) dispatch({ type: 'APPROVE_CONFLICT', claim: e.current });
    else dispatch({ type: 'APPROVE_FAILED', error: … });   // 500 etc. — still retryable
  }
  ```
  Adopting the server state re-runs the (machine) gate, so the now-illegal action disables itself —
  no conflict loop. Don't *retry* a 409; **reconcile** it.
- **Transferable note:** any optimistic mutation over shared server state — edit, status change,
  assignment, like/unlike. The durable defence is **optimistic concurrency at the server boundary**
  (a version / ETag → `409` on mismatch); the client reconciles to the returned current state. Rule:
  **`500` → retry; `409` → reconcile.** Local guards are for UX (don't offer the obviously-illegal);
  the server is the source of truth.
- **Prevention:** handle a 409 conflict as its own case — don't fold it into the generic/retryable
  error path; read the server's current (newer) state from the 409 response and reconcile the view to
  it. The server is the authority, so the client takes the newer version; retrying the same action
  against the stale local view would only conflict again.

---

## #6 — Out-of-order system event corrupts state (a webhook that bypasses the machine)

- **Context:** a system event (a payment webhook firing `MARK_PAID`) arrives at a server endpoint on
  its **own clock**, independent of the human workflow — so it can arrive **out of order**, before
  the prerequisite state. `MARK_PAID` is legal only from `approved` (§2).
- **Symptom:** the webhook fires while the claim is still `under_review`; the claim jumps straight to
  `paid`, **skipping `approved`** — a paid claim nobody approved. Corruption.
- **Repro:** `claims/e2e/payment-webhook-out-of-order.spec.ts` + the `payment-webhook` MSW handler —
  fire the webhook on an `under_review` claim, assert it stays `under_review` (and a webhook on an
  `approved` claim still legally → `paid`).
- **Root cause:** the handler applied the change with a **raw write** to the server store, never
  checking the transition rules — so "illegal from this status" never got a chance to refuse it.
  Mind the layers: the *store* is **server** data and the XState machine is the **client's** UI
  runtime — different layers that can't share one running instance. What they CAN share is the pure
  **transition rules** (the §2 table / `canFire`) — portable domain logic that runs at any door. The
  server door simply skipped them. **The rules aren't ambient; they guard only the doors that call
  them** — the UI door did, the webhook door didn't. (Types don't help — `paid` is a *valid shape*;
  only the *transition* rule forbids the jump.)
- **Fix pattern:** route system events through the **same legality** at the ingestion boundary:
  ```ts
  if (!canFire(claim.status, 'MARK_PAID')) return reject(claim); // 409 / dead-letter — no-op
  // …only then apply the transition
  ```
  `canFire(status, 'MARK_PAID')` is true only from `approved`, so an early webhook is refused. (Drop
  vs **buffer/defer** — since the payment really happened — is a domain call; either way, never apply
  the illegal transition.)
- **Transferable note:** **every** entry point that mutates domain state must pass through the
  transition rules — UI actions AND non-UI ones: webhooks, queue consumers, cron jobs, admin tools,
  bulk imports. Out-of-order arrivals are normal when an external system runs on its own clock;
  validate the transition at *each* door, especially the ones that aren't the UI.
- **Prevention:** every door that changes domain state must go through the transition rules — not
  only the UI, but webhooks, queues, cron jobs, and admin tools too. (The rules — `canFire` / the §2
  table — are pure and portable; share them across client and server, since the running machine and
  the server store are different layers.)

---

## #7 — Session expires mid-transition: auth belongs in its own layer, not the state machine

- **Context:** an authenticated action is in flight (here: the 2s approve `POST`) when the actor's
  session lapses. The server answers **401 Unauthorized**.
- **Symptom (two of them):**
  1. *The naive bug:* the 401 is folded into the generic error path and shown as a retryable failure
     (`❌ Error: Request failed (401)`), Approve still offered. Retrying just 401s again — the
     credential is gone, not the request — so the UI dead-ends on an action that can never succeed.
  2. *The tempting-but-wrong fix:* add a `sessionExpired` flag **to the page's domain reducer** and
     gate on it. It passes the test, but it has put a **cross-cutting auth concern inside the claim's
     domain state** — the wrong layer. Auth is orthogonal to the claim status machine and to the
     request lifecycle; smearing it into the reducer is the real defect this kata teaches.
- **Repro:** `claims/e2e/approve-session-expiry.spec.ts` + fixture `CLM-4010` — its approve returns
  401 after the 2s delay; assert a re-auth prompt appears, the claim stays `under_review` (nothing to
  reconcile), and after "sign in again" the claim **reloads** and the view is actionable again.
- **Root cause:** two response classes were collapsed into one, and the recovery layer was wrong.
  A 401 is categorically different from the neighbours:
  - **500 → retry** — the *request* may succeed next time.
  - **409 → reconcile** — the *record* changed; adopt the server's current state (#5).
  - **401 → re-authenticate** — the *actor's authority* lapsed; the record and the request are both
    fine. A blind retry just 401s again, and there is nothing to reconcile.
  And the lapse + recovery is **auth-layer state**, not domain state: while logged out, the in-memory
  snapshot is stale and untrusted, so recovery is to **re-establish from the server (reload)**, not
  to flip a flag and resume.
- **Fix pattern:** give the 401 its own error type, route it to a **session layer** (not the domain
  reducer), and **reload** on re-auth:
  ```ts
  // api boundary: a distinct error, like the 409's ClaimConflictError
  if (res.status === 401) throw new SessionExpiredError();
  // a cross-cutting SessionProvider owns { expired, epoch } + a global re-auth prompt
  // the page only READS it: catch the 401 → session.expire() (NOT a domain dispatch)
  catch (e) {
    if (e instanceof SessionExpiredError) session.expire();
    else if (e instanceof ClaimConflictError) dispatch({ type: 'APPROVE_CONFLICT', … }); // 409
    else dispatch({ type: 'APPROVE_FAILED', … });                                        // 500
  }
  // re-auth bumps an epoch the load effect depends on → the view RELOADS from authority
  useEffect(() => { load(id) }, [id, session.epoch]);
  ```
  The claim reducer is left **completely untouched** — the proof that auth never entered the domain.
- **Transferable note:** any authenticated mutation can have its credential expire mid-flight — pay,
  submit, save, transition. Two habits: (1) classify the failure by **what broke** — request (5xx →
  retry), record (409 → reconcile), actor (401 → re-auth). (2) keep auth/session in its **own layer**
  (an interceptor + an app-level auth boundary), orthogonal to both the domain status machine and the
  request lifecycle; its recovery is a **refetch**, not a resume. (A 403 differs again — "this actor
  never had the right", a permanent denial, not a recoverable lapse.)
  See also `state-kinds-synthesis.md` §1 and §4: auth/session is a separate state kind, not a claim
  status or request lifecycle flag.
- **Prevention:** a cross-cutting concern like auth/session must usually be its own separate layer —
  keep it out of a feature's domain state machine. A 401 is about the actor, not the claim or the
  request, so it goes to a session boundary (re-auth + reload from the server), never into the claim
  reducer.

---

## #8 — Retried transition without an idempotency key fires twice (lost response, not lost request)

- **Context:** a mutating request (here: the 2s approve `POST`) is retried after a network failure.
  The retry is correct in principle — a lost connection might mean the request never arrived. But a
  lost *response* is indistinguishable from a lost *request*: the server may have already done the
  work and only the reply went missing. Network delivery is **at-least-once**, not exactly-once.
- **Symptom:** the retry succeeds and the UI shows `approved` — it looks perfectly fine to the user.
  But the transition was **applied twice** server-side (the lost first attempt + the retry). With a
  real non-idempotent side effect (issue a payment, send an email, write an audit row) that is a
  silent duplicate. The bug is invisible from the happy-path UI.
- **Repro:** `claims/e2e/approve-retry-idempotency.spec.ts` + fixture `CLM-3300` — its approve applies
  the transition but loses the FIRST response (`HttpResponse.error()`); `api.ts` retries once on a
  network `TypeError`. A `_debug/approve-applied` probe counts real applications; assert it is exactly
  **1** after the retry. RED before the fix: `applied === 2`.
- **Root cause:** the retry carried **no identity** — each attempt was an independent POST, so the
  server could not tell "this is the same logical operation, already done" from "a brand-new approve".
  Note a `canFire`/legality guard alone does **not** fix this: the second attempt from `approved`
  would be illegal → **409**, which the client misreads as an F1 **concurrent-edit conflict** (#5) —
  "another reviewer changed it" — even though it was the actor's *own* approval that landed.
- **Fix pattern:** an **idempotency key** — a token identifying the logical operation, sent on BOTH
  the original and the retry, deduped at the server:
  ```ts
  // client: generate ONCE per logical op, OUTSIDE the retry loop (a per-attempt key defeats it)
  const idempotencyKey = crypto.randomUUID();
  try { return await postApprove(id, idempotencyKey); }
  catch (e) { if (e instanceof TypeError) return await postApprove(id, idempotencyKey); throw e; }
  // server: if we already produced a result for this key, return it WITHOUT re-applying
  if (key && seen.has(key)) return json(seen.get(key));
  // …apply once, then: seen.set(key, result)
  ```
  The key must be **stable across the retry** (same logical intent) yet **unique per intent** — so it
  is generated once, above the retry, and reused. It belongs to the **request lifecycle layer**, not
  the domain machine (the machine decides *whether* APPROVE is legal; the key makes *delivering* it
  safe).
- **Transferable note:** any retried mutation needs this — pay, submit, transition, send. Retrying is
  right; making the retry **safe** is the missing half. Two server postures combine: legality (the
  rules — #6) guards *illegal* transitions, idempotency guards *duplicate* ones. Pair every retry with
  a key the server dedupes on; without it "retry on timeout" silently double-applies whenever the
  response (not the request) was the thing that got lost.
- **Prevention:** an idempotency key is sent (the same one on the original and the retry), and the
  server returns the already-produced `approved` result instead of applying the transition a second
  time — so a retried request fires the transition exactly once.

---

## #9 — Stale edit clobbers a newer value: optimistic concurrency on a field (not a transition)

- **Context:** two writers change the **same field value** (here: a claim's `amount`) based on the
  same starting point. One loads `amount = 5000` and edits to `7000`; meanwhile another actor (or the
  same user in **another tab**, or a queued offline edit on reconnect) sets it to `8888`. This is NOT
  a status transition — the state machine has nothing to say about a value edit; it is **concurrency
  on a value**, a separate axis.
- **Symptom:** the second save is based on a **stale snapshot**, and last-write-wins applies it
  blindly → the newer `8888` is silently overwritten with `7000` (a **lost update**). No error, no
  trace; the actor who wrote `8888` never learns it was discarded.
- **Repro:** `claims/e2e/edit-offline-divergence.spec.ts` + fixture `CLM-2200` — load (version 1), a
  concurrent edit advances the server to `8888` (version 2), then a save based on version 1 must be
  refused so `8888` survives. A second test proves a re-based save then **knowingly** overwrites.
  RED before the fix: the naive PATCH ignores the base version → server ends at `7000`.
- **Root cause:** the write carried **no base version**, so the server could not tell a fresh write
  from one built on data that had since moved. Distinct from #5 (a stale *transition* — approve on a
  changed claim): this is a stale *value edit*, and the defence lives in the **transport layer**
  (a version token), not the domain machine. See `state-kinds-synthesis.md` §1 and §4 for the
  transport/concurrency split.
- **Fix pattern — optimistic concurrency (ETag / If-Match):**
  ```ts
  // load carries the version as an ETag (a TRANSPORT token, not domain state)
  const { claim, version } = await getClaim(id);            // ETag → version
  // the write echoes the base version it saw
  await fetch(url, { method: 'PATCH', headers: { 'If-Match': String(version) }, … });
  // server refuses a stale write instead of clobbering
  if (Number(ifMatch) !== currentVersion) return json(current, { status: 409, ETag: currentVersion });
  // client reconciles: adopt the server's current claim + version (re-base) …
  case 'SAVE_CONFLICT': return { ...state, claim: server.claim, version: server.version, /* KEEP draft */ };
  ```
  Crucially the 409 forbids a **blind** overwrite, not overwriting itself: after reconciling to the
  fresh version the client **keeps the user's draft**, so a second save is a **consented,
  version-safe** overwrite — bug (silent clobber) vs feature (informed overwrite) is exactly the
  presence of **consent**.
- **Two-tab writes (F6) — same mechanism.** The same claim open in two tabs is just two writers: the
  second tab saves on a stale version → the same 409 → reconcile. The version check protects
  regardless of *how many* tabs or *why* the base went stale (offline gap, parallel tab, other actor).
  A cross-tab proactive refresh (`BroadcastChannel` / `storage` event) is a UX nicety **on top** —
  it warns a tab sooner — but it is not the safety net; the server-side version check is.
  *(MSW boundary, noted honestly: MSW handlers + store run in each tab's page heap, so two tabs cannot
  share a server through MSW — hence F6 is covered here as a note, not a separate harness.)*
- **Transferable note:** classify the write by its axis — a **transition** (legality / the machine)
  vs a **value edit** (concurrency / a version token). For value edits across any boundary (multi-tab,
  multi-user, offline-then-sync) attach a version (ETag/If-Match or a `version` column) and have the
  server **refuse, not clobber**, a stale write; the client reconciles. Last-write-wins is only safe
  when a lost update is genuinely acceptable.
- **Prevention:** split by what is being written. For a **state change**, reject the second (stale)
  call and update the claim in state to the server's current value. For a **value**, show the user the
  conflict and let them confirm they want to save their new value. Either way the write carries its
  base **version**, and the server rejects it when that version is behind the current one.
