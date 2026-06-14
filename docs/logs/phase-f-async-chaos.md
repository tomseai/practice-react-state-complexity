# Phase F - Async chaos

Status: in progress (2026-06-14) — F1 (concurrent edit) + F2 (out-of-order webhook) + F3 (session
expiry) + F4 (retry/idempotency) done; F5–F6 next
Started: 2026-06-14

## Goal (from plan)

Stress the model at the **seams between the three clocks** (§3: human / system / client) —
optimism vs authority, ordering, retry, divergence. A correct model (proven synchronously in
A–E) is necessary but not sufficient; the production bugs live where time, network, and other
actors misbehave. Each scenario = MSW handler + Playwright test + the model's response,
catalogued in `notes/async-bug-catalog.md` (continues #1–#4 from Phase A).

Workflow per scenario = a Drill-Mode **kata**: agent scaffolds the broken exercise (MSW + red
test + symptom) and stops; the user diagnoses + gives the fix direction; agent types it; the
user writes the Prevention line.

Scenario menu: F1 concurrent edit (done) · F2 out-of-order webhook (MARK_PAID before approved) ·
F3 session expiry mid-transition · F4 retry-after-timeout without double-fire · F5 reconnect →
newer server version than dirty draft · F6 two-tab writes.

## F1 — concurrent edit: optimistic approve the server rejects (409) (done, 2026-06-14)

**Scenario (optimism vs authority).** Fixture `CLM-7700` is approvable locally (under_review, EU,
verified, cleared) so the button is enabled — but its approve `POST` returns **409** with the
claim's **current** server state in the body (bumped to `needs_info`: another reviewer changed it
first). The client decided APPROVE on a now-stale snapshot.

**Red baseline** (`4ce4fa8`): `lib/mock-claims.ts` fixture + `lib/mocks/handlers.ts` 409-with-current-
state branch (`APPROVE_CONFLICTS`) + `e2e/approve-concurrent-edit.spec.ts` asserting the view
reconciles to `needs_info` (and re-approve is then disabled). RED: the view stayed on stale
`under_review` with a generic error.

**Diagnosis (user).** Split the `.catch` by error type; handle 409 differently and adopt the server's
current claim into state. Agent refinements: the reconcile target is the server's *current* state
(`needs_info`, not "approved"), and the 409 **body was being discarded** in `api.ts` (generic
`if (!ok) throw`), so it must be surfaced first.

**Fix (3 parts).**
- `lib/api.ts` — `ClaimConflictError` carries the server's current claim; `approveClaim` throws it on
  409 (instead of a generic error).
- `app/claims/[id]/claimDetailReducer.ts` — new `APPROVE_CONFLICT` event → **reconcile**: adopt the
  server claim + a conflict message (distinct from the retryable `APPROVE_FAILED`).
- `app/claims/[id]/page.tsx` — the approve `.catch` splits: `ClaimConflictError` → `APPROVE_CONFLICT`
  (reconcile), else `APPROVE_FAILED` (retryable, #2). After reconcile the machine gate
  (`canFireOnMachine`) disables Approve on the now-`needs_info` claim — no conflict loop.

**Lesson banked:** a local guard validates a **stale snapshot** — necessary but not sufficient; the
authority is the server boundary (optimistic concurrency: version/etag → 409). **`500` → retry;
`409` → reconcile.** Catalogued as `async-bug-catalog.md` #5 (Prevention by the user).

70 unit + **5 e2e** green, `tsc` clean. Commit F1 fix = `c3673f0`.

## F2 — out-of-order payment webhook (`MARK_PAID` before approved) (done, 2026-06-14)

**Scenario.** The payment service fires `MARK_PAID` on its own clock → it can arrive **before** the
claim is approved. Added a `POST /api/claims/:id/payment-webhook` endpoint. NAIVE handler (red): a
**raw store write** to `paid` regardless of status, so an early webhook jumps `under_review → paid`,
skipping `approved`.

**Red baseline** (`487f8cb`): the webhook handler + `e2e/payment-webhook-out-of-order.spec.ts`. The
test fires the webhook and reads status **within one page load** (a `page.reload()` re-seeds the
in-memory MSW store and would wipe the effect; also waits for the detail to render first so MSW is
active before the raw `page.evaluate` fetches). RED: early webhook → `paid`.

**Diagnosis (user).** "Shouldn't the state machine refuse a transition to a wrong status?" — exactly.
Key correction from the user: **the `store` is server data, the XState machine is the client's** —
different layers, can't share a running instance. What they share is the **transition rules**
(`canFire` / §2 table), pure portable domain logic. So the fix isn't "route through the machine" but
"route through the same rules."

**Fix.** `lib/mocks/handlers.ts` imports `canFire` and guards the webhook:
`if (!canFire(claim.status, 'MARK_PAID')) return 409 no-op`. `MARK_PAID` is legal only from
`approved`, so an early webhook is refused at the **ingestion boundary**; a legal one (from
`approved`) still → `paid`. (Drop vs buffer/defer is a domain call; either way never apply the illegal
transition.)

**Lesson banked:** a state machine isn't ambient — it guards only the doors that **call the rules**.
The UI door was guarded; the webhook (server) door wasn't. Every entry point that mutates domain
state — UI, webhooks, queues, cron, admin — must pass through the same transition rules. Catalogued
as `async-bug-catalog.md` #6 (Prevention by the user). 70 unit + **7 e2e** green, `tsc` clean.
Commit F2 fix = `4413522`.

## F3 — session expiry mid-transition (401) (done, 2026-06-14)

**Scenario.** Fixture `CLM-4010` is approvable locally, but the session lapses while the 2s approve
`POST` is in flight → the server answers **401**. A 401 is neither retryable (500) nor a reconcile
(409): the actor's credential expired, not the claim or the request.

**Red baseline** (`c3028a8`): `lib/mock-claims.ts` fixture + a `SESSION_EXPIRED` 401 branch in the
approve handler + `e2e/approve-session-expiry.spec.ts` asserting a re-auth prompt appears, the claim
stays `under_review` (nothing to reconcile), and after "sign in again" the claim reloads. RED: the
naive code folds the 401 into the generic retryable error path.

**Diagnosis (user) — and a corrected first cut.** The agent's first fix put a `sessionExpired` flag
**in the claim reducer** + a `SESSION_RESTORED` event. The user rejected it: "to by nemalo byť
machine state — skôr by sa mal claim načítať odznova pri prihlásení." That is the real lesson: auth
is a **cross-cutting layer**, orthogonal to the claim status machine and the request lifecycle, and
recovery after a session gap is to **re-establish from the server (reload)**, not resume a stale
snapshot. The first cut was reverted before the red baseline was committed (keeping the usual
`red → green → docs` rhythm).

**Fix (corrected model).**
- `lib/api.ts` — `approveClaim` throws `SessionExpiredError` on 401 (distinct from the 409
  `ClaimConflictError` and a retryable 500).
- `lib/session.tsx` — an app-level `SessionProvider` owning `{ expired, epoch }` + a global re-auth
  prompt; wrapped around the `/claims` subtree in `layout.tsx`. A 401 from any request trips it.
- `app/claims/[id]/page.tsx` — the approve `.catch` routes 401 → `session.expire()` (NOT a domain
  dispatch); the load effect keys off `session.epoch`, so re-auth **reloads** the claim from the
  server. The **claim reducer is left completely untouched** — the proof that auth never entered the
  domain.

**Lesson banked.** Not every async failure belongs in the state machine. Classify by **what broke** —
request (500 → retry), record (409 → reconcile), actor (401 → re-auth + reload). Keep auth/session in
its own cross-cutting layer; its recovery is a refetch, not a resume. Catalogued as
`async-bug-catalog.md` #7 (Prevention by the user: "a cross-cutting concern like auth/session must
usually be its own separate layer"). Commits: red `c3028a8`, green `21afa7d`. 70 unit + **8 e2e**
green, `tsc` clean.

## F4 — retry/idempotency (lost response, not lost request) (done, 2026-06-14)

**Scenario.** Fixture `CLM-3300` is approvable, but its approve **applies** server-side and then
**loses the FIRST response** (`HttpResponse.error()` = a timeout). `lib/api.ts` retries once on a
network `TypeError` — the realistic "retry on timeout" half. The retry is correct (a lost connection
might mean the request never arrived); network delivery is **at-least-once**, not exactly-once.

**Red baseline** (`eb6b000`): fixture `CLM-3300` + a `RETRY_LOST_RESPONSE` branch that applies on
every attempt and errors on the first + an `approveApplied` counter exposed via a test-only
`GET /api/claims/:id/_debug/approve-applied` probe + naive retry-without-key in `approveClaim` +
`e2e/approve-retry-idempotency.spec.ts`. The test clicks Approve once, sees the UI reach `approved`
(looks fine), then asserts the transition was applied **exactly once**. RED: `applied === 2` — the
keyless retry double-fired; with a real side effect (payment / email / audit row) that is a silent
duplicate, invisible from the happy-path UI.

**Diagnosis (user).** The retry itself is right; it must be made **distinguishable**. Send an
**idempotency key** — generated once per logical operation, sent on both the original and the retry —
so the server recognises the retry as the SAME operation and returns the stored result. (User's
direction: "pošle sa idempotency key a potom zo servera approved.")

**Fix.**
- `lib/api.ts` — `approveClaim` generates ONE `crypto.randomUUID()` key **outside** the retry loop and
  passes it (via an `Idempotency-Key` header) to both `postApprove` attempts. A per-attempt key would
  defeat the purpose.
- `lib/mocks/handlers.ts` — the approve handler dedupes on the header: a key it has already produced a
  result for returns that stored result **without re-applying** (`approveByKey` map). So `applied`
  stays 1 and the retry gets back the original `approved`.

**Lesson banked.** Retrying is right; making the retry **safe** is the missing half. A `canFire`
legality guard alone does NOT fix it — the second attempt from `approved` would be illegal → 409,
which the client misreads as an F1 conflict (#5) on the actor's *own* approval. Legality guards
*illegal* transitions; idempotency guards *duplicate* ones — both are server postures, and the key
lives in the **request lifecycle layer**, not the domain machine. Catalogued as
`async-bug-catalog.md` #8 (Prevention by the user). Commits: red `eb6b000`, green `87208c7`.
70 unit + **9 e2e** green, `tsc` clean.

## Next

F5 offline divergence · F6 two-tab writes.

- Commits omit the `Co-Authored-By` trailer (user preference).
