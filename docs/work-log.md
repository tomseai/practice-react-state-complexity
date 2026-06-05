# Work log - index

**Current state (2026-06-04):** **Phase A in progress — scaffold done.** Next.js app scaffolded
in **`claims/`**: **Next.js 16.2.7** (Turbopack default) + **React 19.2.4** + TS 5.9, App Router,
no `src/` dir, `pnpm@11.3.0` via Corepack. `tsconfig` hardened (`strict` +
`noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`). pnpm's blocked `sharp`/`unrs-resolver`
build scripts fixed via `allowBuilds` in `claims/pnpm-workspace.yaml` (the gotcha
`hidden/agent-context.md` flagged). **Phase A decisions:** app folder = `claims/`; **fresh insurance
schema** (not reused); no Tailwind; agent scaffolds harness, **user leads `useState` wiring**;
**don't commit yet**. **Feature harness scaffolded + verified:** `msw@2.14.6` (worker in `public/`),
naive flat `domain/claim.types.ts`, 6 seed claims, MSW handlers incl. `POST .../approve` with a 2s
delay, `MswReady` gate, `lib/api.ts`, scoped `/claims` layout, working list page, pure
`ClaimDetailView`, and `app/claims/[id]/page.tsx` left as the **USER SEAM** (runnable stub). `tsc`
+ `next build` green; browser smoke confirmed MSW intercepts (6 claims listed, approve ~2s →
`approved`). **Next (user-led):** in `[id]/page.tsx`, load the claim + wire the approve transition
with separate naive `useState` per concern, then feel the bugs (double-fire, stuck `isLoading`,
stale closure, drifting derived state). **Scaffold + harness committed as `main` `25d124e`**
(local only — not pushed; `.claude/` now gitignored). Phase 0 = `cc81ff4`.

Each entry points to a detail file under `logs/`. Index stays lightweight.

Status convention: `planned` -> `in progress` -> `done`.
After each commit, update the **Current state** line above + the relevant index row + write/append the matching `logs/<feature>.md`.

## Phase 0 - Domain Model + Impossible-State Examples

- [domain-model](logs/phase-0-domain-model.md) - **done** - 2026-06-01

## Phase A - Naive `useState` + one async bug

- [naive-usestate](logs/phase-a-naive-usestate.md) - **in progress** - 2026-06-04 - scaffold +
  harness committed (`25d124e`): Next 16.2.7 / React 19.2.4 in `claims/`, MSW 2s approve, working
  list, `[id]` page = user seam. Next: user-led naive `useState` approve wiring.

## Reference artifact seeds (refined in Phase G)

- `notes/xstate-when-not-to.md` - **seed** - 2026-06-01 - store-vs-machine distinction +
  themes captured from a discussion of recent @DavidKPiano tweets (.can / schemas / agents /
  workflows-as-data / Gherkin=FSM). Now also notes event-level `.can()` vs field-level
  derived rules. Not the finished artifact.
- `notes/state-modeling-patterns.md` - **seed** - 2026-06-01 - state-machine ("what next?")
  vs derived-rules ("what's true now?") distinction, the transitions/authorization/derived/
  binding layering, escalation decision tree, testing-by-layer, and **"bounded by design =
  testable"** (transition table = test matrix; bounding the parallel-axis product). Not the
  finished artifact.
- `notes/claim-model.md` §4 - added the **roles vs permissions (ABAC)** open decision (settle
  at the Phase C/D check-in).
