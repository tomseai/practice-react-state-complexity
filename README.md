# practice-react-state-complexity

A learning project: an **Insurance Claim Review Console** built to train *state modeling* —
what states are possible, who owns transitions, and how async chaos is contained.

This is the state-modeling sister project to `practice-react-performance` (render cost) and
`practice-react-ui-systems` (interaction correctness). Different question: not "how much
render work?" or "does the UI behave under pressure?", but **"which nonsensical states can I
kill with the type model, and which need runtime transition management?"**

The domain is deliberately not tickets: an insurance claim has a real primary status machine
(`draft → submitted → triage → under_review → approved → paid → closed`, plus `rejected`,
`needs_info`, `reopened`) and several parallel sub-states (documents, payment, fraud check,
edit, network). That structure *forces* state-modeling thinking — impossible states like
`approved` with no `approvedAt`, or `paid` while `draft`, are the central problem.

## Approach

Felt-pain ramp, one phase at a time:

- **Phase 0** — domain model on paper (`notes/claim-model.md`): states, transitions, roles,
  time rules, impossible states.
- **Phase A** — naive `useState`, one async bug.
- **Phase B** — `useReducer` + typed events.
- **Phase C** — manual transition table (the "I'm hand-rolling a state machine" breakthrough).
- **Phase D** — discriminated unions: make impossible states unrepresentable at compile time.
- **Phase E** — XState v5 + Stately Studio.
- **Phase F** — async chaos (races, retries, rollbacks, conflicts, expiry) via MSW + Playwright.
- **Phase G** — distillation into permanent reference docs.

Source of truth: [`project-react-state.md`](project-react-state.md). Progress: [`docs/work-log.md`](docs/work-log.md).

## Stack

Next.js (App Router) + React 19 + TypeScript (strict) · discriminated unions + exhaustive
switch · XState v5 · react-hook-form + Zod · TanStack Query (server- vs domain-state
contrast) · Playwright · MSW · SQLite + Drizzle + Auth.js. Package manager: **pnpm**.

## Primary artifacts (the long-term value)

The code can be archived after the project; these reference docs outlive it:

- `notes/impossible-states-catalog.md`
- `notes/state-modeling-patterns.md`
- `notes/async-bug-catalog.md`
- `notes/xstate-when-not-to.md`
- `notes/angular-vs-react-state.md`

Not a production application. A learning vehicle.
