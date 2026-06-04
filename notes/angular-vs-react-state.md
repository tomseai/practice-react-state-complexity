# Angular vs React State Notes

Cross-stack reference, grown as the project evolves. Translation table for state-management
intuition between the user's Angular background and this project's React approach.

Keep this operational, not a framework-war essay.

## NgRx ↔ React `useReducer` + side effects

NgRx (actions + reducers + effects) is conceptually closest to React's `useReducer` plus an
effect layer: actions ≈ typed events, reducers ≈ the pure transition function, effects ≈ the
async side-effect handling (what TanStack Query / explicit effects cover here). The transferable
idea is the *unidirectional event → reducer → new state* loop; what differs is where async lives
and how the store is provided. Fill in concrete comparisons as Phases B–E surface them.

## Signals ↔ derived state

(To fill in: Angular signals/computed vs React derived values + the derived-rules layer from
`state-modeling-patterns.md`.)
