# Phase A - Naive `useState` + one async bug

Status: done (2026-06-13) — all 4 bugs fixed + catalogued; check-in passed → Phase B
Started: 2026-06-04

## Goal (from plan)

Claim list + detail with a **separate `useState` per concern** (no reducer, no machine) and
**one async transition (approve)** via a 2s MSW delay. The scaffold is intentionally fragile to
provoke the first felt-pain bugs: double-click double-fires, stale closures, stuck `isLoading`,
derived state drifting out of sync. This baseline is what later phases (`useReducer` → manual
transition table → discriminated unions → XState) are measured against.

## Step 1 — Scaffold (done, 2026-06-04)

Decisions confirmed at Phase A start:
- App folder = **`claims/`** (matches sister projects' `tickets/`; supersedes the plan's old
  `src/`-at-root sketch).
- DB = **fresh insurance schema** (recommended path), not reused from the sister projects.
- Styling: **no Tailwind** — keep focus on state modeling, not CSS. Plain inline/`globals.css`.

What was scaffolded:
- `pnpm@11.3.0` activated via Corepack; `create-next-app` into `claims/`.
- Versions: **Next.js 16.2.7** (Turbopack default), **React 19.2.4**, TypeScript 5.9, ESLint 9.
- App Router, **no `src/` dir**, import alias `@/*`.
- `tsconfig.json` hardened per plan: added `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`
  on top of `strict`.
- pnpm blocked build scripts for `sharp` + `unrs-resolver` (the exact gotcha
  `hidden/agent-context.md` warned about). Fix: set `allowBuilds: { sharp: true, unrs-resolver: true }`
  in `claims/pnpm-workspace.yaml`, then `pnpm install`.
- `claims/.gitignore`: added `!.env.example` so the planned `claims/.env.example` isn't swallowed by
  the `.env*` ignore (root `.gitignore` already had this exception; aligned the nested one).
- Replaced create-next-app boilerplate landing page with a minimal placeholder pointing to `/claims`;
  removed the now-unused `page.module.css`.

Verification: `tsc --noEmit` clean; `next build` green (routes `/` and `/_not-found`).

## Step 2 — Feature harness scaffolded (done, 2026-06-04)

User decision at the check-in: **agent scaffolds the skeleton, user leads the `useState` wiring**;
**don't commit yet**.

Agent-built harness (the "boring" half):
- `msw@2.14.6` installed (dev); approved its build script in `pnpm-workspace.yaml`; worker copied to
  `claims/public/mockServiceWorker.js` via `msw init`.
- `domain/claim.types.ts` — **intentionally naive flat `Claim`** (optional companion fields → §6
  impossible states are representable on purpose). Header comment forbids "fixing" it to a union
  before Phase D.
- `lib/mock-claims.ts` — 6 deterministic seed claims across the lifecycle (3 `under_review` with
  verified docs + cleared fraud, so approve is meaningful).
- `lib/mocks/handlers.ts` — MSW: `GET /api/claims`, `GET /api/claims/:id`, and
  `POST /api/claims/:id/approve` with a **2s `delay`** (the Phase A async boundary). In-memory store,
  permissive (no legality/auth guard yet — that's Phase C/D).
- `lib/mocks/browser.ts` + `app/claims/_components/MswReady.tsx` — worker started behind a gate so
  the first fetch can't race the worker (keeps MSW-setup races out of the bug surface).
- `lib/api.ts` — `listClaims` / `getClaim` / `approveClaim` fetch wrappers (the seams to wire state around).
- `app/claims/layout.tsx` — scopes MSW to `/claims`.
- `app/claims/page.tsx` — list view, **fully working reference** (naive `useState` fetch). Navigable.
- `app/claims/_components/ClaimDetailView.tsx` — pure read-only presentation + `actions` slot.
- `app/claims/[id]/page.tsx` — **USER SEAM**: runnable stub with a banner spelling out the exercise
  (candidate concerns, the bugs to feel). Detail load + approve wiring is left for the user.
- `.claude/launch.json` — preview/dev config for the `claims` app on port 3000.

Verification: `tsc --noEmit` clean; `next build` green (routes `/`, `/claims`, `/claims/[id]`).
Runtime smoke (browser, MSW): `GET /api/claims` intercepted → 6 claims, list renders all 6 rows;
`POST .../approve` resolved in ~2015ms → `status:'approved'` + `approvedAt`/`approvedBy`; no console
errors. Preview server then stopped.

## Step 3 — Bug #1 double-click double-fire: naive impl + red test (in progress, 2026-06-13)

User wired the approve transition in `app/claims/[id]/page.tsx` with a **separate naive `useState`
per concern** (`claim` / `isLoading` / `loadError` / `isApproving` / `approveError` / `canApprove`).
All four Phase A bugs planted by design and **verified live in the browser**:

- **#1 double-fire** — button gated on `canApprove`, not `isApproving`; 3 clicks → **3 POST /approve**.
- **#4 derived drift** — `canApprove` held in state, never recomputed; after approve the status is
  `approved` but the button stays enabled and `canApprove` stays `true` (screenshotted).
- **#3 no cleanup** — `useEffect` has no cleanup; **StrictMode double-fetches** (2× GET per mount).
  Nuance: React 19 dropped the "setState on unmounted component" warning, so the unmount race is
  **silent**; and the `← all claims` link is a hard `<a>` reload that aborts the in-flight request,
  so the classic symptom is masked (would need a soft `Link` nav detail→detail to observe).
- **#2 stuck `isApproving`** — `catch` never resets `isApproving`; **planted but dormant** (the MSW
  handler always returns 200, so it needs an approve-fails handler to trigger).

Harness note: the in-memory MSW store lives in the page context (`const store = freshSeed()`), so it
**resets on every full reload**; it only persists across client-side (SPA) navigation.

Test harness: **Playwright** installed (config + Chromium); first async-chaos spec
`e2e/approve-double-fire.spec.ts` asserts the transition fires **exactly once** — currently **RED**
(received 2). Run with `pnpm -C claims test:e2e`. Committed **before the fix** as `main` `93c6021`.

**Fix (done, 2026-06-13):** user diagnosed "button stays clickable" and applied `disabled` +
`if (isApproving) return`. The red test proved that **insufficient** — a same-task double-click
beats React's re-render and the handler reads a stale `isApproving`. Robust fix added: a
**synchronous `useRef` in-flight guard** (check-and-set before the request, release in `finally`);
`disabled` kept for UX only. Test tightened to a synchronous double-click (`page.evaluate`) to
isolate #1 from #4 — **GREEN**. User wrote the `Prevention` line; catalogued as
`notes/async-bug-catalog.md` #1. Fix commit `main` `f6ef6e8`.

Key lesson banked: render-bound guards (`disabled`, state reads in a handler) lag a render behind;
only a ref mutates synchronously. `useState` = what gets drawn; `useRef` = remembered-but-not-drawn.

## Step 4 — Bug #4 derived drift: compute, don't store (done, 2026-06-13)

User first patched with `setCanApprove(false)` on approve — works for the one transition, but it's
symptom-level: `canApprove` stored in `useState` is a second source of truth that needs a manual
sync at every status change (load + approve already; reject/reopen/refetch would each need one more).
Refactored to **compute during render**: deleted the `canApprove` state + both setters, added
`const canApprove = claim?.status === 'under_review' && !isApproving;`, simplified to
`disabled={!canApprove}`. Drift is now impossible by construction.

Key lesson banked: **derived value ≠ state.** In React, derived state is a plain `const` computed in
the render body (the component re-runs each render); no hook/setter. "If you can compute it from
existing state, it isn't state." Regression test `e2e/approve-drift.spec.ts` (approve → button
disabled) — GREEN. User wrote the `Prevention`; catalogued as `async-bug-catalog.md` #4. Commit `7e173ad`.

## Step 5 — Bug #2 stuck loading flag: reset in `finally` (done, 2026-06-13)

Added an approve-fails fixture: `CLM-5500` (approvable in the UI) always returns 500 after the 2s
delay (`APPROVE_FAILS` in `lib/mocks/handlers.ts`). Red test `e2e/approve-error.spec.ts` (committed
pre-fix as `222756c`) showed the stuck flag — on failure `⏳ Approving…` persisted and the button
stayed disabled, because `setIsApproving(false)` lived only on the success path. User's `Prevention`:
reset in `finally`. Fix moved `setIsApproving(false)` into `.finally` (beside the ref release) so it
runs on success and error alike — GREEN. Catalogued as `async-bug-catalog.md` #2. Fix `fd14f7e`.

Key lesson banked: "always runs" teardown belongs in `finally`; resetting only in `.then` means
every new error path is a chance to forget.

## Step 6 — Bug #3 stale-async load race: gallery repro + AbortController (done, 2026-06-13)

First attempt (route-based detail→detail nav) was a **dead end and a real finding**: Next App Router
**remounts** `/claims/[id]` on a param change (verified live — a stale slow load never clobbered the
new view), so the stale result lands on a dead instance and is silently ignored (React 19 also
dropped the unmount-setState warning). That route-nav test was a false-negative, so it was discarded.

The visible, testable form needs a component that **stays mounted** while its target changes. Built
`/gallery/stale-load-race` (a mounted master-detail panel, `selectedId` in state) + slow-load fixture
`CLM-9001` + red test `e2e/stale-load-race.spec.ts` (select slow then fast → stale slow result
clobbers the fast one). Committed pre-fix as `8558d46`. User diagnosed (no check that the resolved
result matches the current `selectedId`) and chose **`AbortController`**; fix threads an
`AbortSignal` through `getClaim`, the effect aborts on change/unmount → green. Same cleanup added to
the `/claims/[id]` load effect as hygiene (silent there, but correct). Catalogued #3. Fix `4b36ee9`.

Key lesson banked: "the request came back" ≠ "the request I still want came back." Cancel
(`AbortController`) or ignore (`active` flag in cleanup) a superseded async result.

## Phase A — bugs complete (awaiting check-in)

All four planted bugs fixed, each with a red→green e2e test and a catalogue entry:
#1 double-fire (`useRef` guard), #2 stuck flag (`finally`), #3 stale load (AbortController),
#4 derived drift (compute-don't-store). 4 e2e specs green; `notes/async-bug-catalog.md` #1–#4 written
(Preventions by the user). **Next: Phase A check-in → Phase B (`useReducer` + typed events).**

## Open / next

- Commits: scaffold+harness `6750a0c`, naive + red `93c6021`, #1 `f6ef6e8`, #4 `7e173ad`,
  #2 red `222756c` + fix `fd14f7e`, #3 red `8558d46` + fix `4b36ee9` (all local only — not pushed).
  `.claude/` gitignored. DB (SQLite + Drizzle) still deferred — Phase A ran on the in-memory MSW store.
- Note: from 2026-06-13, commits omit the `Co-Authored-By` trailer (user preference).
