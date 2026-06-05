# Phase A - Naive `useState` + one async bug

Status: in progress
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

## Open / next (USER seam)

- **User leads:** open `app/claims/[id]/page.tsx`, load the claim and implement the approve
  transition with a **separate naive `useState` per concern** (intentionally fragile). Then provoke
  the felt-pain bugs: double-click double-fire, stuck `isLoading`, stale closure on unmount,
  drifting derived state.
- Committed as `main` `25d124e` (scaffold + harness; local only, not pushed). `.claude/` added to
  `.gitignore` (local tooling, like `.vscode`). DB (SQLite + Drizzle) still deferred — Phase A runs
  on the in-memory MSW store; wire DB only when persistence is actually needed.
