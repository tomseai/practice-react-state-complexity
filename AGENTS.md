# Agent guidance - practice-react-state-complexity

Source of truth: `docs/project-plan.md` (committed canonical plan) + `docs/work-log.md`.
The root `project-react-state.md` is now just a compatibility pointer to the plan. Project plan,
work log, and per-feature logs are committed; private agent memory (if any) lives in gitignored `hidden/`.

Third project in the trilogy (perf -> UI -> state).

## Learning mode (inherited from the UI project)

New bug katas default to **Drill Mode**:
- The agent may generate boring scaffolding, mocks, and test harness code.
- The agent should NOT solve a new bug kata before the user diagnosis step.
- The user writes the `Prevention` line for the relevant catalog in their own words.
- The agent reviews, verifies, fills missing edge cases, and cleans up after the user-led step.
- Explicit user requests can override this mode for mechanical work.

The same spirit applies upstream of katas: for modeling decisions (impossible states,
transition rules, guards) the agent scaffolds structure and the user leads the judgment calls.

## Logging discipline

After every git commit:
- Update or create `docs/logs/<feature>.md` (detail: what changed, decisions, open questions)
- Update `docs/work-log.md` (current state header + index pointer)

New feature/phase = new log file + new index entry.

## Phase check-in rule

Each phase ends with a check-in with the user before the next begins. No preemptive steps.

## Imports

@docs/project-plan.md
@docs/work-log.md
@hidden/agent-context.md
