import type { Claim } from './claim.types';
import type { ClaimEventType } from './claim.transitions';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE C — guards (authorization layer, claim-model.md §4: ABAC).           ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  The transition table answers "is this event LEGAL from this status?".      ║
// ║  Guards answer "may THIS actor fire it?" — a permission PLUS claim/actor     ║
// ║  attributes. Authorization is ABAC: we never check a role name, only the    ║
// ║  required permission + attributes. Both legality and authorization must     ║
// ║  hold to perform an event.                                                  ║
// ╚══════════════════════════════════════════════════════════════════════════╝

export type Permission =
  | 'claim:submit'
  | 'claim:triage'
  | 'claim:request_info'
  | 'claim:provide_info'
  | 'claim:review'
  | 'claim:approve'
  | 'claim:reject'
  | 'claim:close'
  | 'claim:reopen';

export type Actor = {
  id: string;
  permissions: ReadonlySet<Permission>;
  approvalLimit: number; // max claim amount this actor may approve
  region: string;
};

// The permission each event requires (§4). MARK_PAID is intentionally absent —
// it's fired by the payment webhook (system), not an actor.
export const REQUIRED_PERMISSION: Partial<Record<ClaimEventType, Permission>> = {
  SUBMIT: 'claim:submit',
  START_TRIAGE: 'claim:triage',
  REQUEST_INFO: 'claim:request_info',
  PROVIDE_INFO: 'claim:provide_info',
  START_REVIEW: 'claim:review',
  APPROVE: 'claim:approve',
  REJECT: 'claim:reject',
  CLOSE: 'claim:close',
  REOPEN: 'claim:reopen',
};

/** Does the actor hold the permission this event requires? (System events with
 *  no required permission are not actor-authorizable → false.) */
export function hasPermission(actor: Actor, event: ClaimEventType): boolean {
  const required = REQUIRED_PERMISSION[event];
  return required !== undefined && actor.permissions.has(required);
}

// WORKED EXAMPLE (§4) — the full ABAC predicate for APPROVE. Permission PLUS:
//  - amount within the actor's approval limit (seniority/delegation),
//  - same region (scope),
//  - fraud check cleared (cross-axis invariant — kills impossible-state #6),
//  - actor ≠ claimant (no self-approval — impossible-state #7).
export function canApprove(actor: Actor, claim: Claim): boolean {
  return (
    actor.permissions.has('claim:approve') &&
    claim.amount <= actor.approvalLimit &&
    claim.region === actor.region &&
    claim.fraudCheck === 'cleared' &&
    actor.id !== claim.claimantId
  );
}

// ── USER SEAM ───────────────────────────────────────────────────────────────
// Model canReject the same way. The judgment call: which of canApprove's five
// checks apply to REJECT, and which don't? Think about what APPROVE authorizes
// (a payout) versus what REJECT does (deny), and what holds regardless of the
// decision. Not every approve-check belongs here.
export function canReject(actor: Actor, claim: Claim): boolean {
  // TODO(you): replace this stub with the ABAC predicate for REJECT.
  return false;
}
