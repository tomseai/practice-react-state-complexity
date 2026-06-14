# Phase F - Async chaos

Status: in progress (2026-06-14) — F1 (concurrent edit) done; F2–F6 next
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

## Next

F2–F6 (see menu). F2 (out-of-order `MARK_PAID`) is a good next — it can show the machine defends
"for free" via illegality-by-absence (or reveal it needs buffering); needs a webhook endpoint the
app reacts to.

- Commits omit the `Co-Authored-By` trailer (user preference).
