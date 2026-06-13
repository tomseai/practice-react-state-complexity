# Work log - index

**Current state (2026-06-13):** **Phase A in progress — bug #1 (double-fire) fixed.** Next.js app scaffolded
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
stale closure, drifting derived state). **User wired the approve transition** (`[id]/page.tsx`,
6 naive `useState`); all 4 bugs planted + verified live. **Playwright set up**; first async-chaos
spec `e2e/approve-double-fire.spec.ts` asserts approve fires once — **RED (got 2)**, committed
**before the fix**. **Bug #1 (double-fire) DONE:** user's `disabled` + `isApproving` guard proved insufficient (rapid
same-task double-click beats the re-render; stale closure), so fixed with a **synchronous `useRef`
in-flight guard** (release in `finally`); test tightened to a synchronous double-click → **green**.
User wrote the `Prevention`; `notes/async-bug-catalog.md` #1 created. **Next (user-led):** remaining
Phase A bugs — #4 derived drift (shares the `canApprove`-in-state root cause, likely next), #2 stuck
`isApproving` (needs an approve-fails MSW handler), #3 unmount race (needs soft-nav repro; React 19
has no unmount warning). Commits: scaffold+harness `6750a0c`, naive+red test `93c6021`, double-fire
fix `f2ea522` (local only — not pushed). Phase 0 = `f88a12d`.

Each entry points to a detail file under `logs/`. Index stays lightweight.

Status convention: `planned` -> `in progress` -> `done`.
After each commit, update the **Current state** line above + the relevant index row + write/append the matching `logs/<feature>.md`.

## Phase 0 - Domain Model + Impossible-State Examples

- [domain-model](logs/phase-0-domain-model.md) - **done** - 2026-06-01

## Phase A - Naive `useState` + one async bug

- [naive-usestate](logs/phase-a-naive-usestate.md) - **in progress** - 2026-06-13 - scaffold +
  harness (`6750a0c`); user wired naive `useState` approve, all 4 bugs planted; bug #1 double-fire
  fixed with a synchronous `useRef` guard, e2e green, catalogued (`f2ea522`). Next: bugs #4/#2/#3.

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
- `notes/async-bug-catalog.md` - **started** - 2026-06-13 - entry **#1 double-click double-fire**
  (render-bound guards lag a render → synchronous `useRef` guard; Prevention written by the user).
  First real catalogue entry, not just a seed.
