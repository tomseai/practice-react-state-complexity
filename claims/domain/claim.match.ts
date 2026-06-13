import { type Claim, assertNever } from './claim.model.draft';

// ── Worked example: exhaustive matching over the discriminated union ─────────
// Two payoffs of the Phase D model show up here:
//
//  1. NARROWING — inside each `case` the compiler knows the exact variant, so
//     companion fields are accessible WITHOUT optional chaining or `!`. There is
//     no `claim.approvedAt` outside the `approved` case (it does not exist on the
//     type there) — the impossible access is a compile error, not a runtime one.
//
//  2. EXHAUSTIVENESS — the `default` branch passes `claim` to assertNever, whose
//     parameter is `never`. If any variant is unhandled, `claim` is not narrowed
//     to `never` and the call fails to type-check. Add an 11th status to the
//     union, or delete a case below, and this stops compiling — the type tells
//     you exactly where you forgot to handle it.
export function summarizeClaim(claim: Claim): string {
  switch (claim.status) {
    case 'draft':
      return 'Draft — not yet submitted';
    case 'submitted':
      return `Submitted at ${claim.submittedAt}`;
    case 'triage':
      return 'In triage';
    case 'needs_info':
      return 'Awaiting more information from the claimant';
    case 'under_review':
      return `Under review by ${claim.reviewerId}`;
    case 'approved':
      return `Approved by ${claim.approvedBy} at ${claim.approvedAt}`;
    case 'paid':
      return `Paid at ${claim.paidAt}`;
    case 'rejected':
      return `Rejected at ${claim.rejectedAt}: ${claim.rejectionReason}`;
    case 'closed':
      return `Closed (${claim.closeReason}) at ${claim.closedAt}`;
    case 'reopened':
      return `Reopened at ${claim.reopenedAt}: ${claim.reopenReason}`;
    default:
      // Unreachable while the switch is exhaustive; a compile error here means a
      // variant is unhandled above.
      return assertNever(claim);
  }
}
