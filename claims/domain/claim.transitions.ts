import type { ClaimStatus } from './claim.types';

// Phase C result: the primary-status transition table from notes/claim-model.md
// encoded as data. This is the domain state machine: which event is legal from
// which status, and what status it leads to. Authorization is a separate layer
// in claim.guards.ts.

// Backbone events (notes/claim-model.md §2).
export type ClaimEventType =
  | 'SUBMIT'
  | 'START_TRIAGE'
  | 'REQUEST_INFO'
  | 'PROVIDE_INFO'
  | 'START_REVIEW'
  | 'APPROVE'
  | 'REJECT'
  | 'MARK_PAID'
  | 'CLOSE'
  | 'REOPEN';

// For each status: the legal events and the status each leads to. A missing
// entry means the transition is illegal; illegality is modeled by absence, not
// by an ad hoc runtime branch.
export const TRANSITIONS: Record<
  ClaimStatus,
  Partial<Record<ClaimEventType, ClaimStatus>>
> = {
  draft: { SUBMIT: 'submitted' },
  submitted: { START_TRIAGE: 'triage' },
  triage: {
    REQUEST_INFO: 'needs_info',
    START_REVIEW: 'under_review',
    REJECT: 'rejected',
  },
  needs_info: { PROVIDE_INFO: 'triage', REJECT: 'rejected' },
  under_review: {
    REQUEST_INFO: 'needs_info',
    APPROVE: 'approved',
    REJECT: 'rejected',
  },
  approved: { MARK_PAID: 'paid' },
  paid: { CLOSE: 'closed' },
  rejected: { CLOSE: 'closed' },
  closed: { REOPEN: 'reopened' },
  reopened: {
    START_REVIEW: 'under_review',
    REJECT: 'rejected',
  },
};

/** The status that (status, event) leads to, or null if the transition is illegal. */
export function nextStatus(
  status: ClaimStatus,
  event: ClaimEventType,
): ClaimStatus | null {
  return TRANSITIONS[status][event] ?? null;
}

/** Is this event legal from this status? (Legality only — not authorization.) */
export function canFire(status: ClaimStatus, event: ClaimEventType): boolean {
  return nextStatus(status, event) !== null;
}
