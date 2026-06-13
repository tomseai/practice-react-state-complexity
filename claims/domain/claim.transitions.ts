import type { ClaimStatus } from "./claim.types";

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE C — the heart: the primary-status transition table, BY HAND.         ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  This is the §2 status × event matrix from notes/claim-model.md encoded as  ║
// ║  data. It is the DOMAIN state machine (which status may follow which, under ║
// ║  which event) — a different layer from the component's UI/async reducer     ║
// ║  (LOAD_*/APPROVE_*) you built in Phase B.                                    ║
// ║                                                                            ║
// ║  This layer answers ONLY "is this event legal from this status, and what    ║
// ║  status does it lead to?" — it is authorization-agnostic. WHO may fire it   ║
// ║  (ABAC: permission + attributes) is the next layer: claim.guards.ts.        ║
// ║                                                                            ║
// ║  As you fill this in, the realization the project is after lands: you are   ║
// ║  hand-rolling a state machine. Phase E ports it to XState; the point is to  ║
// ║  feel why first.                                                            ║
// ╚══════════════════════════════════════════════════════════════════════════╝

// Backbone events (notes/claim-model.md §2).
export type ClaimEventType =
  | "SUBMIT"
  | "START_TRIAGE"
  | "REQUEST_INFO"
  | "PROVIDE_INFO"
  | "START_REVIEW"
  | "APPROVE"
  | "REJECT"
  | "MARK_PAID"
  | "CLOSE"
  | "REOPEN";

// For each status: the legal events and the status each leads to. A MISSING
// entry means the transition is illegal (a `-` cell in the §2 table) — we model
// illegality by absence, not by a runtime `if`.
//
// USER SEAM (Phase C): fill every row from notes/claim-model.md §2. `draft` is
// done as the pattern; encode the other nine. (Remember the resolved decisions:
// reopened re-enters at under_review; MARK_PAID is the webhook on approved.)
export const TRANSITIONS: Record<
  ClaimStatus,
  Partial<Record<ClaimEventType, ClaimStatus>>
> = {
  draft: { SUBMIT: "submitted" },
  submitted: { START_TRIAGE: "triage" },
  triage: {
    REQUEST_INFO: "needs_info",
    START_REVIEW: "under_review",
    REJECT: "rejected",
  },
  needs_info: { PROVIDE_INFO: "triage", REJECT: "rejected" },
  under_review: {
    REQUEST_INFO: "needs_info",
    APPROVE: "approved",
    REJECT: "rejected",
  },
  approved: { MARK_PAID: "paid" },
  paid: { CLOSE: "closed" },
  rejected: { CLOSE: "closed" },
  closed: { REOPEN: "reopened" },
  reopened: {
    START_REVIEW: "under_review",
    REJECT: "rejected",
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
