import type { Claim } from './claim.types';
import { canFire, type ClaimEventType } from './claim.transitions';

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
export const REQUIRED_PERMISSION: Partial<Record<ClaimEventType, Permission>> =
  {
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

// The ACTOR's authority to approve, EXCLUDING the fraud sub-state precondition:
//  - permission, amount within the approval limit (seniority/delegation),
//  - same region (scope), actor ≠ claimant (no self-approval — impossible #7).
// Split out from canApprove so the XState machine (Phase E3b) can source the
// fraud requirement from the fraud_check REGION (a cross-region guard) rather
// than the claim snapshot. Callers without a machine (e.g. the UI) use the full
// canApprove below.
export function canApproveAuthority(actor: Actor, claim: Claim): boolean {
  return (
    actor.permissions.has('claim:approve') &&
    claim.amount <= actor.approvalLimit &&
    claim.region === actor.region &&
    actor.id !== claim.claimantId
  );
}

// WORKED EXAMPLE (§4) — the full ABAC predicate for APPROVE: the actor's
// authority PLUS the fraud sub-state precondition (fraud check cleared — the
// cross-axis invariant that kills impossible-state #6).
export function canApprove(actor: Actor, claim: Claim): boolean {
  return canApproveAuthority(actor, claim) && claim.fraudCheck === 'cleared';
}

// REJECT authorization. Note what it does NOT check vs canApprove: `approvalLimit`
// (a denial authorizes no payout) and `fraudCheck` (you may — often should —
// reject a flagged claim). Authorization is the actor's scope, not the claim's
// merit, so the same region scope + no-self-review still apply.
export function canReject(actor: Actor, claim: Claim): boolean {
  return (
    actor.permissions.has('claim:reject') &&
    claim.region === actor.region &&
    actor.id !== claim.claimantId
  );
}

// The full gate: an actor may perform an event only if it is BOTH legal from the
// current status (transition table) AND authorized (ABAC guard). Attribute-rich
// events route to their predicate; the rest need only the permission.
export function canPerform(
  actor: Actor,
  claim: Claim,
  event: ClaimEventType,
): boolean {
  if (!canFire(claim.status, event)) return false;
  switch (event) {
    case 'APPROVE':
      return canApprove(actor, claim);
    case 'REJECT':
      return canReject(actor, claim);
    default:
      return hasPermission(actor, event);
  }
}
