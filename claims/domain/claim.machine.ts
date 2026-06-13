import { setup } from 'xstate';
import type { ClaimEventType } from './claim.transitions';
import type { Claim } from './claim.types';
import { type Actor, canApprove, canReject, hasPermission } from './claim.guards';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE E — the backbone state machine in XState v5.                         ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  E1 (done): legality only — `on` maps event → target; an event absent from  ║
// ║  a state's `on` is ignored ("illegality by absence", = the table's empty    ║
// ║  cells). claim.machine.test.ts proves machine ≡ the §2 table.               ║
// ║                                                                            ║
// ║  E2 (here): GUARDS — the full ABAC layer from Phase C (canPerform), now as  ║
// ║  XState `guard`s. The machine needs CONTEXT: bare status can't decide        ║
// ║  authority, so the claim + actor ride along in `context` (option A). The     ║
// ║  machine STATE is authoritative for the backbone status; `context.claim.     ║
// ║  status` is just data the guards don't read.                                ║
// ║                                                                            ║
// ║  Guard routing mirrors canPerform exactly:                                  ║
// ║   - APPROVE / REJECT → the attribute-rich predicates canApprove / canReject  ║
// ║     (which already include the permission check).                            ║
// ║   - the actor-driven permission-only events → one shared `hasPermission`     ║
// ║     guard that reads `event.type` and checks the required permission.        ║
// ║   - MARK_PAID → NO guard. It is a system/webhook event, not actor-driven;    ║
// ║     hasPermission(actor,'MARK_PAID') is always false (no actor permission),  ║
// ║     so guarding it would block the webhook forever. Authority for a system   ║
// ║     event lives at the ingestion boundary (who may POST it), not on an       ║
// ║     actor permission — so the transition itself stays open.                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝

export type ClaimContext = {
  claim: Claim;
  actor: Actor;
};

export const claimMachine = setup({
  types: {
    context: {} as ClaimContext,
    input: {} as ClaimContext, // provided at createActor(machine, { input })
    events: {} as { type: ClaimEventType },
  },
  guards: {
    // The SAME pure predicates from Phase C (claim.guards.ts), now wired as named
    // XState guards. A transition with a failing guard simply does not fire — the
    // same outcome as an illegal-by-status event.
    canApprove: ({ context }) => canApprove(context.actor, context.claim),
    canReject: ({ context }) => canReject(context.actor, context.claim),
    // Shared across every actor-driven permission-only event: read which event
    // fired and check the actor holds its required permission (§4 map).
    hasPermission: ({ context, event }) => hasPermission(context.actor, event.type),
  },
}).createMachine({
  id: 'claim',
  context: ({ input }) => input,
  initial: 'draft',
  states: {
    draft: {
      on: { SUBMIT: { target: 'submitted', guard: 'hasPermission' } },
    },
    submitted: {
      on: { START_TRIAGE: { target: 'triage', guard: 'hasPermission' } },
    },
    triage: {
      on: {
        REQUEST_INFO: { target: 'needs_info', guard: 'hasPermission' },
        START_REVIEW: { target: 'under_review', guard: 'hasPermission' },
        REJECT: { target: 'rejected', guard: 'canReject' },
      },
    },
    needs_info: {
      on: {
        PROVIDE_INFO: { target: 'triage', guard: 'hasPermission' },
        REJECT: { target: 'rejected', guard: 'canReject' },
      },
    },
    under_review: {
      on: {
        REQUEST_INFO: { target: 'needs_info', guard: 'hasPermission' },
        // Attribute-rich: APPROVE is legal from under_review AND fires only if
        // canApprove holds (permission + limit + region + fraud cleared + non-self).
        APPROVE: { target: 'approved', guard: 'canApprove' },
        REJECT: { target: 'rejected', guard: 'canReject' },
      },
    },
    // System event — no actor guard (see header).
    approved: { on: { MARK_PAID: 'paid' } },
    paid: {
      on: { CLOSE: { target: 'closed', guard: 'hasPermission' } },
    },
    rejected: {
      on: { CLOSE: { target: 'closed', guard: 'hasPermission' } },
    },
    closed: {
      on: { REOPEN: { target: 'reopened', guard: 'hasPermission' } },
    },
    reopened: {
      on: {
        START_REVIEW: { target: 'under_review', guard: 'hasPermission' },
        REJECT: { target: 'rejected', guard: 'canReject' },
      },
    },
  },
});
