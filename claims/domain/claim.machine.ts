import { setup, and, stateIn } from 'xstate';
import type { ClaimEventType } from './claim.transitions';
import type { Claim } from './claim.types';
import {
  type Actor,
  canApproveAuthority,
  canReject,
  hasPermission,
} from './claim.guards';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE E — the claim state machine in XState v5.                            ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  E1: backbone legality (machine ≡ §2 table). E2: ABAC guards (canPerform    ║
// ║  fidelity). E3a: PARALLEL SUB-STATES (§3 axes). E3b: a CROSS-REGION guard.   ║
// ║  E4: TEMPORAL auto-archive (§5) via `after` delayed transitions.            ║
// ║                                                                            ║
// ║  This is where XState earns its keep. §3 has independent axes that advance   ║
// ║  on their own clocks (documents/payment/fraud_check — system; user_edit/     ║
// ║  network — client). The hand-rolled table can't model concurrency; here it   ║
// ║  is one `type: 'parallel'` machine whose regions run independently. The       ║
// ║  machine VALUE becomes an object: { backbone, documents, payment,            ║
// ║  fraudCheck }. An event is offered to every region; each region handles it    ║
// ║  only if it has a matching transition (event names are distinct per axis).   ║
// ║                                                                            ║
// ║  OVERLAP (resolved for fraud in E3b): the axes exist BOTH as regions AND as  ║
// ║  fields on context.claim. APPROVE now reads fraud from the fraudCheck REGION ║
// ║  (stateIn) — the region is authoritative — while the actor's authority still ║
// ║  comes from context (canApproveAuthority). documents/payment remain in       ║
// ║  context for now; same stateIn pattern applies if/when a guard needs them.   ║
// ╚══════════════════════════════════════════════════════════════════════════╝

// §3 sub-state axis events — separate vocabulary from the §2 backbone events.
export type SubStateEventType =
  // documents
  | 'UPLOAD'
  | 'VERIFY'
  | 'REJECT_DOC'
  | 'RE_UPLOAD'
  // payment
  | 'START_PAYMENT'
  | 'PAYMENT_OK'
  | 'PAYMENT_FAILED'
  | 'RETRY'
  // fraud_check
  | 'START_CHECK'
  | 'CLEARED'
  | 'FLAGGED';

export type ClaimMachineEvent = { type: ClaimEventType | SubStateEventType };

export type ClaimContext = {
  claim: Claim;
  actor: Actor;
};

// §5 temporal rule: a non-terminal claim idle this long auto-archives (system
// CLOSE, reason 'expired'). Exported so tests advance the clock by the same span.
// CAVEAT: 90 days exceeds setTimeout's ~24.8-day (2^31-1 ms) cap, so on a REAL
// clock this `after` overflows and fires almost immediately (Node warns
// TimeoutOverflowWarning). Tests use SimulatedClock to verify the logic; a real
// deployment needs a persisted deadline + a periodic checker, not in-process
// `after`. See notes/xstate-when-not-to.md (Feature limits, A).
export const INACTIVITY_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export const claimMachine = setup({
  types: {
    context: {} as ClaimContext,
    input: {} as ClaimContext, // provided at createActor(machine, { input })
    events: {} as ClaimMachineEvent,
  },
  // Named delay (§5). E4 uses `after` delayed transitions to auto-archive.
  delays: { INACTIVITY_TIMEOUT: INACTIVITY_MS },
  guards: {
    // E3b: the actor's authority comes from context; the fraud precondition is
    // read from the fraud_check REGION (see the APPROVE transition's `and`).
    canApproveAuthority: ({ context }) => canApproveAuthority(context.actor, context.claim),
    canReject: ({ context }) => canReject(context.actor, context.claim),
    // Wired only on backbone permission-only transitions, so event.type is a
    // backbone event there; cast narrows the wider machine-event union.
    hasPermission: ({ context, event }) =>
      hasPermission(context.actor, event.type as ClaimEventType),
  },
}).createMachine({
  id: 'claim',
  type: 'parallel',
  context: ({ input }) => input,
  states: {
    // ── REGION 1: the §2 backbone (the E1/E2 machine, now a region) ──────────
    backbone: {
      initial: 'draft',
      states: {
        // E4 WORKED EXAMPLE — temporal auto-archive (§5). `after` fires a delayed
        // transition once the state has been entered for INACTIVITY_TIMEOUT with
        // no re-entry. An abandoned draft auto-closes (reason 'expired' is applied
        // by persistence when entering closed; the machine just moves the status).
        // SCOPE LIMIT (option A): `after` resets only on backbone re-entry, NOT on
        // sub-state activity — so a documents/payment event does NOT keep the claim
        // alive. §5 wants whole-claim inactivity; that needs a reset-on-every-event
        // timer (option B). Noted in xstate-when-not-to.
        draft: {
          on: { SUBMIT: { target: 'submitted', guard: 'hasPermission' } },
          after: { INACTIVITY_TIMEOUT: { target: 'closed' } },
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
            // CROSS-REGION GUARD (E3b): authority from context AND the fraud_check
            // REGION being 'cleared'. The fraud requirement is no longer read from
            // context.claim — the region is now authoritative. This is the payoff
            // of co-locating the axes in one machine: one region's transition can
            // depend on another region's current state.
            APPROVE: {
              target: 'approved',
              guard: and(['canApproveAuthority', stateIn({ fraudCheck: 'cleared' })]),
            },
            REJECT: { target: 'rejected', guard: 'canReject' },
          },
        },
        approved: { on: { MARK_PAID: 'paid' } }, // system event — no actor guard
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
    },

    // ── REGION 2: fraud_check (§3) — WORKED EXAMPLE ──────────────────────────
    // idle → running (START_CHECK); running → cleared (CLEARED) / flagged (FLAGGED).
    // cleared/flagged are terminal for the axis.
    fraudCheck: {
      initial: 'idle',
      states: {
        idle: { on: { START_CHECK: 'running' } },
        running: { on: { CLEARED: 'cleared', FLAGGED: 'flagged' } },
        cleared: {},
        flagged: {},
      },
    },

    // ── REGION 3: documents (§3) — YOUR TURN ─────────────────────────────────
    // missing → uploaded (UPLOAD); uploaded → verified (VERIFY) / rejected
    // (REJECT_DOC); rejected → uploaded (RE_UPLOAD). verified is terminal.

    documents: {
      initial: 'missing',
      states: {
        missing: { on: { UPLOAD: 'uploaded' } },
        uploaded: { on: { VERIFY: 'verified', REJECT_DOC: 'rejected' } },
        rejected: { on: { RE_UPLOAD: 'uploaded' } },
        verified: {}, // terminal for the axis
      },
    },

    // ── REGION 4: payment (§3) — YOUR TURN ───────────────────────────────────
    // not_started → pending (START_PAYMENT); pending → paid (PAYMENT_OK) / failed
    // (PAYMENT_FAILED); failed → pending (RETRY). paid is terminal.

    payment: {
      initial: 'not_started',
      states: {
        not_started: { on: { START_PAYMENT: 'pending' } },
        pending: { on: { PAYMENT_OK: 'paid', PAYMENT_FAILED: 'failed' } },
        failed: { on: { RETRY: 'pending' } },
        paid: {}, // terminal for the axis
      },
    },
  },
});
