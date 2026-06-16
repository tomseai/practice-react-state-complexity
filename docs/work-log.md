# Work log - index

**Current state (2026-06-16):** **PROJECT COMPLETE.** Phases 0-G are done: domain model, naive
`useState` async bugs, `useReducer`, manual transition table + ABAC guards, discriminated-union
model, XState v5 comparison, async-chaos katas, and Phase G distillation. Final reference artifacts:
`notes/state-kinds-synthesis.md` (capstone), `notes/state-modeling-patterns.md`,
`notes/impossible-states-catalog.md`, `notes/async-bug-catalog.md`, `notes/xstate-when-not-to.md`,
and `notes/angular-vs-react-state.md`. Phase G log: `docs/logs/phase-g-distillation.md`; public
readiness cleanup log: `docs/logs/public-prep.md`. Public-facing polish applied: root README and
`claims/README.md` now describe the final implemented project, `.gitignore` protects local Codex/chat
exports, and stale in-code kata instructions were replaced with final-state comments. Technical
post-review cleanup applied: `claim-model.md` now treats `EXPIRE` as an external system event rather
than a long XState delay; `state-modeling-patterns.md` has the final decision-tree heading; and
`async-bug-catalog.md` links #7/#9 back to the capstone state taxonomy. Technical verification at
close: `pnpm test:unit` -> 83 passed; `pnpm build` -> green; `pnpm test:e2e` printed
all 11 Playwright tests as `ok` but timed out before clean process exit around the dev-server lifecycle.
Next steps are cleanup/publishing only, not a new learning phase. App stack in **`claims/`**:
**Next.js 16.2.7** (Turbopack default) + **React 19.2.4** + TS 5.9, App Router,
no `src/` dir, `pnpm@11.3.0` via Corepack. `tsconfig` hardened (`strict` +
`noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`). pnpm's blocked `sharp`/`unrs-resolver`
build scripts fixed via `allowBuilds` in `claims/pnpm-workspace.yaml` (the gotcha
`hidden/agent-context.md` flagged). **Phase A decisions:** app folder = `claims/`; **fresh insurance
schema** (not reused); no Tailwind; agent scaffolds harness, **user leads `useState` wiring**;
**don't commit yet**. **Feature harness scaffolded + verified:** `msw@2.14.6` (worker in `public/`),
naive flat `domain/claim.types.ts`, 6 seed claims, MSW handlers incl. `POST .../approve` with a 2s
delay, `MswReady` gate, `lib/api.ts`, scoped `/claims` layout, working list page, pure
`ClaimDetailView`, and `app/claims/[id]/page.tsx` left as the **USER SEAM** (runnable stub). `tsc`

- `next build` green; browser smoke confirmed MSW intercepts (6 claims listed, approve ~2s →
  `approved`). **Next (user-led):** in `[id]/page.tsx`, load the claim + wire the approve transition
  with separate naive `useState` per concern, then feel the bugs (double-fire, stuck `isLoading`,
  stale closure, drifting derived state). **User wired the approve transition** (`[id]/page.tsx`,
  6 naive `useState`); all 4 bugs planted + verified live. **Playwright set up**; first async-chaos
  spec `e2e/approve-double-fire.spec.ts` asserts approve fires once — **RED (got 2)**, committed
  **before the fix**. **Bug #1 (double-fire) DONE:** user's `disabled` + `isApproving` guard proved insufficient (rapid
  same-task double-click beats the re-render; stale closure), so fixed with a **synchronous `useRef`
  in-flight guard** (release in `finally`); test tightened to a synchronous double-click → **green**.
  **Bug #4 (derived drift) DONE:** user's `setCanApprove(false)` patch was symptom-level; refactored to
  **compute, don't store** — deleted the `canApprove` state + setters, `const canApprove =
claim?.status === 'under_review' && !isApproving`. **Bug #2 (stuck flag) DONE:** approve-fails
  fixture `CLM-5500` (always 500) + red test `e2e/approve-error.spec.ts`; fix moved
  `setIsApproving(false)` into `.finally` (runs on success+error) → green; catalogued #2. **Bug #3
  (stale load race) DONE:** route-nav repro was a dead end (Next **remounts** `/claims/[id]` on param
  change → stale result silently ignored; React 19 has no unmount warning), so built a mounted
  `/gallery/stale-load-race` panel + slow fixture `CLM-9001` + red test; fix threads an `AbortSignal`
  through `getClaim` and aborts on change/unmount (same hygiene added to `[id]` load) → green;
  catalogued #3. All 4 Phase A bugs fixed, 4 e2e specs green, catalog #1–#4 (Preventions by the user).
  **Phase A check-in passed → Phase B started.** **Phase B step 1 DONE:** `/claims/[id]` collapsed from
  5 scattered `useState` into ONE state object + a typed event union (`LOAD_*`/`APPROVE_*`) via
  `useReducer` (`app/claims/[id]/claimDetailReducer.ts`); user modelled State+Events, agent fixed two
  points (approve-fail → `'loaded'` not global `'error'`; dropped redundant `'approved'`). Double-fire
  ref guard + load AbortController retained. 4 e2e green. **Phase B done → Phase C started (the heart).**
  **Phase C step 1 DONE:** `domain/claim.transitions.ts` — the §2 `status × event` table encoded BY
  HAND (user; agent reviewed — all 16 transitions correct, illegality by absence), `nextStatus`/`canFire`
  helpers, legality-only (authorization-agnostic). **Vitest** added (`test:unit`); `claim.transitions.test.ts`
  is the test matrix (restates §2 independently — 19 tests green; "table = test matrix"). **Phase C
  step 2 DONE — ABAC guards:** `domain/claim.guards.ts` — `Actor`/`Permission`, `REQUIRED_PERMISSION`
  + `hasPermission`, `canApprove` (§4 worked) and `canReject` (user-modelled: permission + region +
  no-self; omits `approvalLimit`/`fraudCheck`). Lesson: guard = actor's authority/scope, not claim's
  merit (user's first attempt conflated "claim looks bad" with "may reject"). Guard test matrix → 35
  unit tests total green. **Phase C step 3 DONE — wiring:** added `canPerform(actor, claim, event)`
  (legality `canFire` AND authorization, routed per event) + mock `CURRENT_ACTOR` (`lib/current-actor.ts`);
  the Approve button now derives enabled-state from `canPerform(CURRENT_ACTOR, claim, 'APPROVE')`, not an
  ad-hoc status string. **Phase C COMPLETE** (table + guards + wiring), 42 unit + 4 e2e green. **Next:
  Phase C/D check-in → Phase D** (discriminated unions — make §6 impossible states unrepresentable,
  exhaustive `switch`/`never`). Commits: Phase A `6750a0c`→`4b36ee9`, Phase B `dd3b997`, Phase C
  `fbace3a`/`c2ab5dd`/`5664b36`/**`4b6e70f`** (+ chore `78135e5` Prettier) (local only — not pushed).
  Phase 0 = `f88a12d`. (Commits omit the `Co-Authored-By` trailer from 2026-06-13 per user preference.)
  **Phase C/D check-in passed → Phase D started.** **Phase D step 1 DONE — discriminated-union
  model + exhaustive matcher + compile-time lock** (drafted separately so flat-`Claim` consumers
  keep compiling until migration). Drill Mode: agent scaffolded `ClaimBase` + `ClaimStatusVariant`
  mechanism + 2 worked variants (`draft`/`approved`); **user modelled the other 8**, reviewed
  cell-by-cell vs §6. `domain/claim.model.draft.ts`: base holds identity + the §3 parallel axes
  (orthogonal — the 10×4×4×4 product is NOT enumerated); each status variant carries only its
  state-exclusive companion data; narrowing only where always-true (`approved`→`documents:'verified'`
  #5, `paid`→`payment:'paid'`); `reviewerId` #7, `closeReason`/`closedAt` #8, `reopenReason`/`reopenedAt`
  #10, `approvedAt`/`approvedBy` #1, etc. Lessons: variant = discriminant + state-exclusive only (no
  base duplication); **over-constraining is a bug too** (user's first `under_review` pinned
  `documents:'uploaded'`, forbidding legit verified/rejected docs); self-review stays a GUARD.
  `claim.match.ts` (`summarizeClaim`, exhaustive `switch`/`assertNever`) + `claim.types.compile-test.ts`
  (type-level test matrix — five `@ts-expect-error` lines lock #1/#5/#7/#8/#10 as unconstructable;
  verified by `tsc`, excluded from vitest) + `claim.match.test.ts`. **45 unit + 4 e2e green; `tsc`
  clean (locks firing).** Commit Phase D step 1 = `4553202`. **Phase D step 2 DONE — migration.**
  Modelling fork (user): **snapshot model (A)** — a variant carries only its current state's data, no
  historical timestamps (so `under_review`/`approved` seeds dropped `submittedAt`); accumulation (B,
  layered intersections) rejected for this exercise. Folded the union into `claim.types.ts` (deleted
  flat interface + `claim.model.draft.ts`, repointed imports, moved `assertNever`); rewrote 8 seeds as
  variants (`under_review` +`reviewerId`); approve handler builds a NEW `approved` variant + swaps by
  index (can't mutate fields onto a variant); `ClaimDetailView` renders companion fields via an
  EXHAUSTIVE `switch`/`assertNever`; guard-test factory emits a valid default variant (`as Claim` when
  a test overrides status). `guards.ts`/`transitions.ts`/reducer/api/list/gallery unchanged (base +
  status only). **`tsc` clean (locks firing), 45 unit + 4 e2e green, browser smoke confirmed** (reviewer
  / approved-at-by render, gating correct, console clean). Commit migration = `504de24`.
  **Phase D COMPLETE.** **Side-quest DONE:** created PRIMARY ARTIFACT `notes/impossible-states-catalog.md`
  (4 type patterns + boundary + §6 map; user wrote the Prevention lines) and added the
  snapshot-vs-accumulate axis to `notes/state-modeling-patterns.md`. **Phase D/E check-in passed → Phase E
  started.** **E1 DONE — backbone XState v5 machine (legality only).** `xstate@5.32.0` added; agent
  scaffolded `claim.machine.ts` (`setup({types:{events: {} as {type: ClaimEventType}}})` +
  `createMachine` + 3 worked states); **user ported the other 7 states** from §2 (reviewed cell-by-cell,
  all correct). `on`-absence = illegality by absence (same as the table's empty cells). `claim.machine.test.ts`
  is the **faithful-port proof**: every (status,event) cell agrees with `TRANSITIONS` (machine ≡ table,
  no drift). 48 unit green, `tsc` clean. v5 gotcha banked: `machine.transition` needs a 3rd actorScope arg
  — test transitions via `createActor(machine,{snapshot: machine.resolveState({value})}).start()`. **E1
  takeaway:** for pure legality on a single backbone, XState ≈ the hand table (a wash, even heavier) — the
  honest `xstate-when-not-to` point; value appears with guards (E2) + parallel sub-states (E3) + viz. Commit
  E1 = `11dfe2e`. **E2 DONE — guards (full `canPerform` fidelity in the machine).** Modelling fork:
  claim+actor in machine `context` (option A). `setup({ types:{context,input}, guards })` registers the
  SAME Phase C predicates; routing mirrors `canPerform`: APPROVE→canApprove, REJECT→canReject (agent
  wired APPROVE, **user wired the 4 REJECTs**), the 7 permission-only events → one shared `hasPermission`
  guard reading `event.type`; **`MARK_PAID` ungated** (system/webhook — actor authority lives at the
  ingestion boundary, not a permission). Faithful-port test now runs under an all-pass context (graph
  intact) + a guard-BLOCKING describe (out-of-region/over-limit/missing-permission no-op; MARK_PAID
  fires with no permissions). 53 unit green, `tsc` clean. Commit E2 = `5675121`. **E3a DONE — parallel
  sub-states (§3).** `claim.machine.ts` → `type: 'parallel'` with 4 regions: `backbone` (E1/E2 moved in,
  guards intact) + `fraudCheck` (worked) + `documents` + `payment` (**user modelled**). Value is now
  `{ backbone, documents, payment, fraudCheck }`; events offered to all regions, handled where matched
  (distinct names per axis). Review caught a real bug: user's `verified`/`paid` "good" terminals were
  targeted but undefined — `tsc` misses a dangling target, but XState **throws at machine-creation**
  (`Child state 'verified' does not exist`), killing the whole file; fixed with `verified: {}`/`paid: {}`.
  Tests: faithful-port now reads `.value.backbone`; new region describe walks each axis + an orthogonality
  test (`['SUBMIT','UPLOAD','START_CHECK']` → three clocks at once). 57 unit green, `tsc` clean. Commit
  E3a = `8339f2a`. **E3b DONE — cross-region guard.** Split `canApprove` → `canApproveAuthority`
  (permission/limit/region/non-self) + fraud; `canApprove` unchanged for the UI. Machine's
  `under_review.APPROVE` guard = `and(['canApproveAuthority', stateIn({ fraudCheck: 'cleared' })])` —
  authority from `context`, fraud from the **fraudCheck REGION** (region now authoritative). Tests:
  `machineNext` restores `fraudCheck:'cleared'`; new E3b describe proves a `flagged` region blocks
  APPROVE even when `context.claim` says cleared, and an end-to-end `idle→START_CHECK→CLEARED→APPROVE`
  flow fires only after the region clears. 61 unit green, `tsc` clean. Commit E3b = `6a5562e`. **E4 DONE —
  temporal auto-archive (§5) via `after`.** Option A (per-status delayed transition), worked on `draft`
  (`after: { INACTIVITY_TIMEOUT: 'closed' }`, delay = `INACTIVITY_MS` 90 days); history/actors NOT forced
  (history doesn't fit a flat backbone; request-as-actor → E6). User chose (ii) — draft demo + findings,
  not fanned out. **The real value = two honest XState feature limits** (→ `xstate-when-not-to.md`):
  (A) `after` can't hold long delays — 90 days > setTimeout's ~24.8-day cap → overflows, fires ~immediately
  (Node `TimeoutOverflowWarning`); long timeouts need a persisted deadline + checker. (B) `after` is
  state-scoped, not whole-entity — sub-state activity (UPLOAD) doesn't reset the backbone timer (≠ §5's
  "any activity"). Tests use XState `SimulatedClock` (no setTimeout → immune to overflow): fires after /
  not before the timeout, leaving cancels, limitation proven. 65 unit green, `tsc` clean. Commit (after-attempt)
  = `77723c2`. **E4 CORRECTED — §5 as an EXPIRE system event (right model).** User's insight: a machine
  instance shouldn't *drive* a 90-day delay (actor doesn't survive that long; overflow is just the symptom),
  and §5 itself says temporal = "a normal event, not a special case" — same category as `MARK_PAID`. Removed
  `after`/`delays`, added `SystemEventType='EXPIRE'`; every non-terminal state has `EXPIRE: 'closed'` (ungated);
  `INACTIVITY_MS` kept as DATA for an external checker (`expiresAt = lastActivityAt + INACTIVITY_MS` → fire
  EXPIRE). EXPIRE-event tests replace the SimulatedClock suite. 64 unit green, `tsc` clean, no more overflow
  warning. Commit E4 correction = `cf20cc3`. **E5 DONE — `@xstate/graph` (machine as test generator).**
  `@xstate/graph@3.0.4` devDep; `claim.machine.paths.test.ts`: `getShortestPaths(machine,{input})` proves
  all 10 backbone states reachable (coverage from the graph), and `{toState:…'paid'}` generates the event
  sequence to reach paid (`APPROVE`+`MARK_PAID`) — the machine writes the scenario. Fulfils the
  `state-modeling-patterns` "generate matrix from graph" TODO. 66 unit green, `tsc` clean. Commit E5 = `9d4218b`.
  **E6 DONE — UI wiring (machine as decision oracle). PHASE E COMPLETE.** Modelling fork: **option B**
  (user — don't mix UI/async with domain machine; A would put approve I/O inside the machine). No invoked
  actor; `@xstate/react` installed then removed (unused). `claim.machine.decide.ts` `canFireOnMachine`
  **rehydrates** a snapshot from the claim (backbone + ALL §3 axes — APPROVE reads fraud from the region)
  and returns `.can({type})` — a pure decision function, claim/reducer stays the single source. `[id]/page.tsx`
  Approve gate: `canPerform` → `canFireOnMachine`; load/fetch/ref-guard/abort unchanged (request layer kept
  separate). 70 unit (+4 decide, incl. fraud-rehydration) + 4 e2e green, `tsc` clean, browser smoke (CLM-1001
  true / CLM-1003 false, clean console). Commit E6 = `87fa378`. **Next: Phase E/F check-in → Phase F.**

Each entry points to a detail file under `logs/`. Index stays lightweight.

Status convention: `planned` -> `in progress` -> `done`.
After each commit, update the **Current state** line above + the relevant index row + write/append the matching `logs/<feature>.md`.

## Phase 0 - Domain Model + Impossible-State Examples

- [domain-model](logs/phase-0-domain-model.md) - **done** - 2026-06-01

## Phase A - Naive `useState` + one async bug

- [naive-usestate](logs/phase-a-naive-usestate.md) - **done** - 2026-06-13 - scaffold +
  harness (`6750a0c`); user wired naive `useState` approve, all 4 bugs planted; #1 double-fire fixed
  all 4 bugs fixed — #1 double-fire (`useRef`, `f6ef6e8`), #4 drift (compute, `7e173ad`), #2 stuck
  flag (`finally`, `fd14f7e`), #3 stale load (AbortController + `/gallery/stale-load-race`, `4b36ee9`);
  4 e2e green, catalog #1–#4. **done** — Phase A check-in passed.

## Phase B - `useReducer` + typed events

- [usereducer](logs/phase-b-usereducer.md) - **done** - 2026-06-13 - `/claims/[id]` refactored from
  5 `useState` to one state object + typed event union via `useReducer` (`claimDetailReducer.ts`);
  4 e2e green, behaviour preserved (`dd3b997`).

## Phase C - Manual transition table + guards

- [transition-table](logs/phase-c-transition-table.md) - **done** - 2026-06-13 - §2 table
  (`claim.transitions.ts`, `fbace3a`) + ABAC guards (`claim.guards.ts`, `c2ab5dd`/`5664b36`) +
  `canPerform` wiring into the Approve button (`4b6e70f`). 42 unit + 4 e2e green. Next: Phase D.

## Phase D - Discriminated unions

- [discriminated-unions](logs/phase-d-discriminated-unions.md) - **done** - 2026-06-13 -
  step 1: discriminated-union `Claim` model (user-modelled 8/10 variants) + exhaustive matcher
  (`claim.match.ts`) + compile-time lock (`claim.types.compile-test.ts`, §6 #1/#5/#7/#8/#10
  unconstructable), `4553202`. step 2: snapshot model (A); folded into `claim.types.ts`, 8 seeds +
  approve handler + `ClaimDetailView` (exhaustive switch) + guard-test factory migrated, `guards`/
  `transitions` unchanged; `504de24`. 45 unit + 4 e2e green, browser smoke confirmed. Next: Phase E (XState).

## Phase E - XState v5

- [xstate](logs/phase-e-xstate.md) - **done** - 2026-06-14 - E1–E6 complete: backbone (machine ≡ §2)
  · E2 ABAC guards · E3 parallel sub-states + cross-region guard · E4 §5 auto-archive as an EXPIRE
  system event · E5 `@xstate/graph` (machine as test generator) · E6 UI wiring (machine as decision
  oracle, option B). 70 unit + 4 e2e green. Honest `xstate-when-not-to` findings banked. Commits
  `11dfe2e`→`87fa378`. **Phase E/F check-in passed → Phase F (async chaos) started.** **F1 DONE —
  concurrent edit (optimism vs authority).** Fixture `CLM-7700` approve → **409** with the server's
  current state (`needs_info`: another reviewer changed it first); red baseline `4ce4fa8`. User
  diagnosis: split `.catch` by type, reconcile to server state. Fix: `ClaimConflictError` carries the
  409 body (`api.ts`), `APPROVE_CONFLICT` reducer event reconciles, `page.tsx` `.catch` splits
  (conflict→reconcile, else retryable #2); after reconcile the machine gate disables Approve (no
  loop). Lesson: local guard = stale snapshot (necessary, not sufficient); authority = server boundary;
  **500 → retry, 409 → reconcile.** Catalog #5 (Prevention by user). 70 unit + 5 e2e green. Commit F1
  fix = `c3673f0`. **F2 DONE — out-of-order webhook (`MARK_PAID` before approved).** Added a
  `payment-webhook` endpoint; naive handler raw-wrote `paid` regardless of status → early webhook
  jumped `under_review → paid` (red `487f8cb`). User insight: the `store` is **server** data, the
  XState machine is the **client's** — different layers; they share only the **rules** (`canFire`/§2),
  not a running instance. Fix: guard the webhook with `canFire(status,'MARK_PAID')` (legal only from
  `approved`) → early webhook refused at the ingestion boundary. Lesson: the machine isn't ambient —
  EVERY door that mutates state (UI, webhooks, queues, cron, admin) must pass the same rules. Catalog
  #6 (Prevention by user). 70 unit + 7 e2e green. Commit F2 fix = `4413522`.

  Step detail — E1: backbone machine
  (`claim.machine.ts`, XState v5 `setup`/`createMachine`, user ported 7/10 states) + faithful-port
  test (`claim.machine.test.ts`, machine ≡ §2 table). 48 unit green. Takeaway: at pure legality XState ≈
  the hand table; value comes with guards (E2) + parallel sub-states (E3). Commit `11dfe2e`. E2 done:
  guards mirror `canPerform` in the machine (canApprove/canReject + shared `hasPermission`; MARK_PAID
  ungated as a system event); 53 unit green, commit `5675121`. E3a done: machine → `type:'parallel'`,
  backbone + documents/payment/fraud_check regions (user modelled 2; review fixed missing verified/paid
  terminals — XState throws at creation); orthogonality "three clocks" test. 57 unit green, commit `8339f2a`.
  E3b done: cross-region guard — APPROVE = `and(['canApproveAuthority', stateIn({fraudCheck:'cleared'})])`
  (authority from context, fraud from the region; `canApprove` split, UI unchanged); 61 unit green,
  commit `6a5562e`. E4 done: §5 auto-archive via `after` (option A, worked on `draft`); two `xstate-when-not-to`
  findings — `after` overflows >24.8d, and is state-scoped not whole-entity; tested via `SimulatedClock`.
  then corrected: §5 modeled as an `EXPIRE` system event (ungated, like MARK_PAID) on every non-terminal
  state — a machine shouldn't drive a 90-day timer; an external checker fires EXPIRE. 64 unit green, commits
  `77723c2` (after-attempt) → `cf20cc3` (correction). E5 done: `@xstate/graph` — `getShortestPaths` proves
  backbone coverage + generates a path to `paid` (machine as test generator); 66 unit green, commit `9d4218b`.
  Next: E6 (UI wiring, optional).

## Phase F - Async chaos

- [async-chaos](logs/phase-f-async-chaos.md) - **done** - 2026-06-14 - F1 done: concurrent
  edit / optimism vs authority — fixture `CLM-7700` approve returns 409 with the server's current
  state; client reconciles (ClaimConflictError + `APPROVE_CONFLICT` event) instead of staying stale.
  Red `4ce4fa8`, fix `c3673f0`. 70 unit + 5 e2e green. Catalog #5. F2 done: out-of-order webhook —
  `MARK_PAID` before approved; naive handler raw-wrote `paid`, fix guards the webhook with `canFire`
  (the §2 rules are shared client/server; the machine itself is client-only). Red `487f8cb`, fix `4413522`.
  7 e2e green. Catalog #6. F3 done: session expiry mid-transition — fixture `CLM-4010` approve returns
  401 after the 2s delay. Agent's first cut (a `sessionExpired` flag in the claim reducer) was rejected
  by the user — auth is a **cross-cutting layer**, not domain state; recovery is to **reload from the
  server**, not resume. Corrected: `SessionExpiredError` (api) → app-level `SessionProvider`
  (`{expired, epoch}` + global re-auth prompt) → page routes 401 to `session.expire()` and reloads on
  `session.epoch`; **claim reducer untouched**. Red `c3028a8`, fix `21afa7d`. 70 unit + 8 e2e green.
  Catalog #7 (classify by what broke: 500→retry / 409→reconcile / 401→re-auth+reload). F4 done:
  retry/idempotency — fixture `CLM-3300` approve applies server-side but loses the FIRST response
  (`api.ts` retries once on a network `TypeError`). A keyless retry double-fires the transition
  (`approveApplied === 2`, proven via a `_debug/approve-applied` probe) — invisible from the
  happy-path UI. Fix: one `crypto.randomUUID()` idempotency key generated OUTSIDE the retry loop, sent
  on both attempts; handler dedupes (`approveByKey`) → returns the stored result without re-applying
  (`applied === 1`). A `canFire` guard alone wouldn't fix it (the retry'd 409 would misread as an F1
  conflict on the actor's own approval). Red `eb6b000`, fix `87208c7`. 70 unit + 9 e2e green.
  Catalog #8. F5 done: offline divergence — optimistic concurrency on a VALUE (amount edit, not a
  transition). Version as a transport ETag/If-Match (user fork: not a domain field). Naive PATCH was
  last-write-wins → a stale save clobbered a concurrent change (fixture `CLM-2200`). Fix: server honours
  If-Match → 409 + current state; client `SAVE_CONFLICT` re-bases on the fresh version but KEEPS the
  draft → a second Save is a consented, version-safe overwrite (409 forbids a BLIND overwrite, not
  overwriting). Two e2e (no-clobber + consented overwrite). Red `86c34c9`, fix `7e5ba71`. Catalog #9.
  F6 (two-tab) folded into F5 as a catalog note (same version mechanism; MSW runs per-tab so it can't
  share a server across tabs). 70 unit + 11 e2e green. **PHASE F COMPLETE.** Next: Phase F/G check-in.

## Phase G - Distillation / capstone

- [distillation](logs/phase-g-distillation.md) - **done** - 2026-06-15 - capstone and reference
  artifacts consolidated. `state-kinds-synthesis.md` is the start-here conclusion; `xstate-when-not-to.md`
  finished the negative-space analysis; `state-modeling-patterns.md` was promoted to reference; the
  runnable `claims/examples/review-workflow-phases.ts` worked example was added; `angular-vs-react-state.md`
  now captures NgRx/NGXS/services/signals/forms/global-state guidance. Verification at close:
  83 unit green, build green, 11 e2e assertions printed `ok` but the Playwright command timed out before
  clean dev-server shutdown. **PROJECT COMPLETE.**

## Public readiness cleanup

- [public-prep](logs/public-prep.md) - **done** - 2026-06-16 - root README and `claims/README.md`
  rewritten for public readers, `.gitignore` protects `.codex/` and `chat-history*.md`, stale
  in-code kata instructions removed from current source comments, unit tests and production build
  re-verified.

## Reference artifacts

- `notes/state-kinds-synthesis.md` - **filled (Phase G)** - 2026-06-15 - CAPSTONE complete, sections
  1–5: §1 kinds-of-state taxonomy table (incl. form/draft, server/canonical, transport/concurrency,
  and session as distinct kinds; global/shared called out as scope, not a kind) · §2 A→E
  evolution table with the felt pain per rung · §3 decision-tree flowchart + honest XState tipping
  point · §4 what-not-to-mix + a smells→fix table · §5 protecting the invariant (types vs
  encapsulation; which-invariant-which-mechanism). Linked to the runnable TS worked example
  `claims/examples/review-workflow-phases.ts`. Commit `59edb5e` (+ `2bb9ebf` example). Born from a
  real-world `getReviewCaseActionsState` discussion (commits `e30487b`/`a8dcc7a`/`04afa8b`/`d660f5a`).

- `notes/xstate-when-not-to.md` - **finished (Phase G)** - 2026-06-15 - consolidated into the honest
  "when XState is overkill" artifact: TL;DR + §1 store-vs-machine table (+ the one-line test) + §2 the
  negative space (no ordering rule → store; single backbone at pure legality → table is a wash/lighter,
  E1; the hard part is the layers AROUND the machine → F #6–#9; presentation → derived layer; long
  delays/whole-entity inactivity → not `after`) + when it DOES pay off + §3 the author's themes
  (.can/schemas/agents/workflows-as-data/Gherkin=FSM) + §4 feature limits (E4 `after` overflow +
  state-scoped). TODO pruned, cross-links added. Empirical claims backed by the E/F build.
- `notes/impossible-states-catalog.md` - **reference** - 2026-06-13 - PRIMARY ARTIFACT created as a
  Phase D side-quest. 4 transferable type patterns — #1 variant-carries-required-data, #2
  narrow-an-axis-only-when-invariant, #3 exhaustive `never`, #4 over-constraining-is-a-bug-too — plus
  a **boundary** section (what types must NOT kill: guards #6/#9/self-review, derived rule #4) and a
  `§6 → discipline → pattern` map. **Preventions written by the user.** Real entries, not a seed.
- `notes/state-modeling-patterns.md` - **reference (Phase G tidy)** - 2026-06-15 - state-machine
  ("what next?") vs derived-rules ("what's true now?") distinction, the transitions/authorization/
  derived/binding layering, escalation decision tree, testing-by-layer, **"bounded by design =
  testable"** (transition table = test matrix), the **snapshot-vs-accumulate** axis, the
  **implicit-phase-in-nullable-fields** smell, and **conditional/progressive requiredness** (2026-06-15
  from the real-world `getActionsState` discussion). Header flipped SEED→reference; TODO list pruned
  (done items pointered, two non-blocking repros left as future work).
- `notes/claim-model.md` - **reference** - 2026-06-01 - domain map: primary status graph, parallel
  sub-states, ABAC decision, temporal rule, and the 10 impossible-state examples that drove Phases C-D.
- `notes/async-bug-catalog.md` - **reference** - 2026-06-13/15 - entries **#1 double-fire** (`useRef`
  guard), **#2 stuck loading flag** (`finally`), **#3 stale async load race** (`AbortController` /
  active flag; incl. the Next-remount + React-19-silent stack note), **#4 derived drift** (compute,
  don't store), **#5 concurrent edit** (409 conflict → reconcile to server state; optimism vs
  authority; 500→retry, 409→reconcile), **#6 out-of-order system event** (webhook bypassing the rules;
  guard every door — UI + webhooks/queues/cron — with the §2 transition rules), **#7 session expiry
  mid-transition** (401 ≠ retry ≠ reconcile; auth is a cross-cutting layer, not domain state — route
  it to a session boundary and reload from the server, don't put a flag in the reducer), **#8 retry
  without idempotency key** (a lost RESPONSE is retried but a keyless retry double-fires the
  transition; one key generated outside the retry loop + sent on both attempts + deduped server-side →
  fires once; legality guards illegal transitions, idempotency guards duplicate ones), **#9 stale edit
  / optimistic concurrency on a value** (a value edit is a different axis from a transition; attach a
  version ETag/If-Match, the server refuses a stale write with 409, the client reconciles; a blind
  overwrite is a lost update, a consented re-based overwrite is fine — F6 two-tab folded in as a note).
  Preventions written by the user. Real catalogue entries, not seeds.
