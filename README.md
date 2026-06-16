# practice-react-state-complexity

A learning project for state modeling in React: an Insurance Claim Review Console that makes
invalid states, transition ownership, and async boundary failures concrete.

This is the state-modeling project in a small trilogy:

- `practice-react-performance` - render cost
- `practice-react-ui-systems` - interaction correctness
- `practice-react-state-complexity` - state space, invariants, and transitions

The core question is not "which state library should I use?" It is:

> Which invalid states can the model make impossible, and which invariants need runtime ownership?

## Start Here

- `notes/state-kinds-synthesis.md` - capstone synthesis and state taxonomy
- `notes/state-modeling-patterns.md` - modeling decision tree and practical patterns
- `notes/impossible-states-catalog.md` - discriminated-union and boundary patterns
- `notes/async-bug-catalog.md` - async, retry, conflict, expiry, and concurrency bugs
- `notes/xstate-when-not-to.md` - where XState helps and where it does not
- `notes/angular-vs-react-state.md` - cross-stack translation to Angular, NgRx, NGXS, services, and signals

The canonical project plan is `docs/project-plan.md`; the final project log is `docs/work-log.md`.

## What The App Demonstrates

The domain is deliberately not a toy counter. An insurance claim has:

- a backbone status workflow (`draft`, `submitted`, `triage`, `under_review`, `approved`, `paid`,
  `closed`, plus rejection/reopen paths);
- parallel sub-states such as documents, payment, fraud check, edit state, and network state;
- actor/permission guards;
- runtime boundary failures: duplicate clicks, stuck loading flags, stale async results, 409 conflict,
  out-of-order webhook events, 401 session expiry, idempotent retry, and stale value edits.

The project moves through a felt-pain ramp:

1. naive `useState`;
2. `useReducer` with typed events;
3. a manual transition table;
4. discriminated unions for impossible shapes;
5. XState v5 for parallel regions and graph-based tests;
6. async chaos around the machine;
7. a final synthesis of the state ownership rules.

## Implemented Stack

- Next.js 16 App Router
- React 19
- TypeScript with strict flags
- XState v5
- MSW for mocked server boundaries
- Vitest for unit/model tests
- Playwright for e2e async failure repros
- pnpm

## Run It

```bash
cd claims
pnpm install
pnpm dev
```

Open `http://localhost:3000`.

Useful checks:

```bash
cd claims
pnpm test:unit
pnpm build
pnpm test:e2e
```

Note: on this Windows environment, the e2e assertions passed in the final project run, but the
Playwright-managed dev server sometimes timed out during process shutdown.

## Status

Project complete. This is not a production insurance application; it is a worked learning artifact
about explicit state, invariant ownership, testable state spaces, and authority boundaries.
