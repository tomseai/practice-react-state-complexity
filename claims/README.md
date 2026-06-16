# Claims App

The runnable Next.js app for `practice-react-state-complexity`.

It is a small Insurance Claim Review Console used to demonstrate state-modeling techniques:

- reducer-driven UI/request state;
- a domain transition table;
- ABAC-style guards;
- discriminated unions for impossible status shapes;
- XState v5 for parallel state regions and graph-generated path tests;
- MSW-backed async failure scenarios;
- Playwright repros for race, retry, conflict, expiry, and stale-write bugs.

## Commands

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`.

Checks:

```bash
pnpm test:unit
pnpm build
pnpm test:e2e
```

## Structure

- `app/claims` - claim list/detail UI
- `domain/claim.transitions.ts` - backbone status transition table
- `domain/claim.guards.ts` - actor/permission guards
- `domain/claim.types.ts` - discriminated-union claim model
- `domain/claim.machine.ts` - XState v5 machine
- `lib/mocks/handlers.ts` - MSW server boundary and async failure fixtures
- `e2e/` - Playwright async-chaos katas
- `examples/review-workflow-phases.ts` - DTO-to-phase-union parse-boundary example

The app is intentionally minimal. The long-term value of the project is in the model, tests, and
reference notes in the repository root.
