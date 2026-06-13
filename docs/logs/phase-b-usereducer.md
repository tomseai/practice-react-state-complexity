# Phase B - `useReducer` + typed events

Status: in progress
Started: 2026-06-13

## Goal (from plan)

Replace Phase A's ad-hoc per-concern `useState` with explicit **events**
(`LOAD_*`, `APPROVE_*`, …) as a discriminated union; state becomes **one object**
managed by `useReducer`. The `switch` starts to feel like an implicit state
machine — the bridge to Phase C (manual transition table) and Phase E (XState).

## Step 1 — claim-detail page → useReducer (done, 2026-06-13)

The `/claims/[id]` page's five Phase A `useState` (`claim`, `isLoading`,
`loadError`, `isApproving`, `approveError`) collapsed into one state object +
typed events in `app/claims/[id]/claimDetailReducer.ts`.

- **State (user-modelled):** `{ claim, status, loadError, approveError }`, where
  `status: 'loading' | 'loaded' | 'approving' | 'error'` replaces the two
  booleans. (A real discriminated union over status is deferred to Phase D — kept
  a plain field here.)
- **Events (user-modelled):** `LOAD_STARTED`, `LOAD_SUCCEEDED(claim)`,
  `LOAD_FAILED(error)`, `APPROVE_REQUESTED`, `APPROVE_SUCCEEDED(claim)`,
  `APPROVE_FAILED(error)` — past-tense for outcomes, `*_REQUESTED` for intent.
- **Reducer is pure;** the component does the async work (fetch) and dispatches
  events describing what happened.

Agent review fixed two modelling points the user accepted:
- **`APPROVE_FAILED` must not go to a global `'error'`** (that conflates a failed
  load with a failed approve and would hide the claim). Both approve outcomes now
  return to `'loaded'` (claim stays viewable; inline approve error, button still
  usable). `'error'` is reserved for a failed **load**.
- Dropped the redundant `'approved'` status — "approved-ness" lives in
  `claim.status`; after a successful approve you are simply viewing the claim again.

Carried over from Phase A (still required): the **double-fire `useRef` guard**
(a same-task double-click beats a dispatched event just like it beat `setState`)
and the **load `AbortController`** (#3 hygiene).

Felt-pain noted: because every approve outcome lands in the same status, the
stuck-flag bug (#2) is now **structurally hard** to reintroduce — the win the
plan predicts for Phase B.

Verification: `tsc --noEmit` clean; all 4 e2e specs green (behaviour preserved —
this is a refactor, not a new bug fix). Commit `dd3b997`.

## Open / next

- The list page (`app/claims/page.tsx`) is still naive `useState` — could get the
  same treatment, or left as a simple reference. Decide at the next check-in.
- Exhaustive `switch` with a `never` default is deferred to Phase D (discriminated
  unions); Phase B keeps a plain `default: return state`.
- Commits omit the `Co-Authored-By` trailer (user preference, from 2026-06-13).
