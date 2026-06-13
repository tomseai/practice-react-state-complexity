import { setup } from 'xstate';
import type { ClaimEventType } from './claim.transitions';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE E — the same backbone state machine, now in XState v5.               ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  Phase C encoded §2 as a hand-rolled table (claim.transitions.ts) + helpers ║
// ║  (nextStatus / canFire). Here we express the SAME thing declaratively and   ║
// ║  compare. Step 1 is LEGALITY ONLY — no guards, no actions, no parallel      ║
// ║  sub-states yet (those are steps 2–3), exactly mirroring how the table      ║
// ║  started authorization-agnostic.                                            ║
// ║                                                                            ║
// ║  XState v5 idiom:                                                          ║
// ║   - `setup({ types })` pins the event vocabulary (reused from §2's          ║
// ║     ClaimEventType) and is where guards/actions will be registered later.   ║
// ║   - `createMachine({ initial, states })` lists the states; each state's     ║
// ║     `on` maps an event type → a target state. An event absent from a        ║
// ║     state's `on` is simply ignored — that is XState's "illegality by        ║
// ║     absence", the same principle as the table's missing cells.              ║
// ║                                                                            ║
// ║  YOUR MODELLING TASK: port the remaining 7 states from claim-model.md §2    ║
// ║  (and claim.transitions.ts) into `states` below. The 3 worked examples      ║
// ║  show the shape; finish triage's siblings through reopened.                 ║
// ╚══════════════════════════════════════════════════════════════════════════╝

export const claimMachine = setup({
  types: {
    // Same 10 backbone events as §2. `{ type: ClaimEventType }` gives every event
    // its discriminant; payloads (actor, reviewerId, …) get added in step 2 when
    // guards/actions need them.
    events: {} as { type: ClaimEventType },
  },
}).createMachine({
  id: 'claim',
  initial: 'draft',
  states: {
    // ── WORKED EXAMPLE 1 — single legal exit ────────────────────────────────
    draft: {
      on: { SUBMIT: 'submitted' },
    },

    // ── WORKED EXAMPLE 2 — single legal exit ────────────────────────────────
    submitted: {
      on: { START_TRIAGE: 'triage' },
    },

    // ── WORKED EXAMPLE 3 — fan-out (several legal events from one state) ─────
    triage: {
      on: {
        REQUEST_INFO: 'needs_info',
        START_REVIEW: 'under_review',
        REJECT: 'rejected',
      },
    },
    needs_info: { on: { PROVIDE_INFO: 'triage', REJECT: 'rejected' } },
    under_review: {
      on: {
        REQUEST_INFO: 'needs_info',
        APPROVE: 'approved',
        REJECT: 'rejected',
      },
    },
    approved: { on: { MARK_PAID: 'paid' } },
    paid: { on: { CLOSE: 'closed' } },
    rejected: { on: { CLOSE: 'closed' } },
    closed: { on: { REOPEN: 'reopened' } },
    reopened: {
      on: {
        START_REVIEW: 'under_review',
        REJECT: 'rejected',
      },
    },
  },
});
