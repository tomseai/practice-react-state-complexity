# Public readiness cleanup

Status: done (2026-06-16) - README and public-facing polish before making the repository public.

## Scope

Goal: make the current tree understandable to a first-time public reader without changing project
behavior or rewriting the learning-history logs.

## Changes

- Replaced the root `README.md` with a final-state overview:
  - start-here links to the capstone and catalogs;
  - actual implemented stack only;
  - run/test commands;
  - explicit "learning artifact, not production app" status.
- Replaced the default `claims/README.md` from `create-next-app` with app-specific commands and
  structure.
- Added `.codex/` and `chat-history*.md` to `.gitignore` so local Codex metadata and exported
  conversations are not accidentally staged later.
- Updated current source comments that still read like unfinished kata instructions:
  - `claimDetailReducer.ts` now describes the finished Phase B reducer result;
  - `claim.transitions.ts` now describes the finished Phase C transition table;
  - `app/page.tsx` now links to the claims console instead of saying Phase A is under construction.

## Decisions

- Kept historical phase logs intact. They intentionally describe the learning sequence, including
  red tests, user seams, and intermediate scaffolding.
- Kept `AGENTS.md` / `CLAUDE.md` tracked. They are not secrets; they document the agent workflow used
  to build the learning artifact.

## Verification

- `pnpm test:unit` in `claims/` -> 83 tests passed.
- `pnpm build` in `claims/` -> production build and TypeScript passed.
