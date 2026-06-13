// ─────────────────────────────────────────────────────────────────────────
// Phase D — DISCRIMINATED-UNION claim model.
//
// Replaces the Phase A naive flat record. The §6 TYPE-tagged impossible states
// (#1, #5, #7, #8, #10) are now UNREPRESENTABLE: each status variant carries
// exactly its companion data, so e.g. `approved` with no `approvedAt`, or
// `under_review` with no `reviewerId`, cannot be constructed. The guard/invariant
// states (#6, #9) stay in claim.guards.ts; the derived rule (#4) is computed.
//
// Locked by domain/claim.types.compile-test.ts (type-level test matrix) and
// exercised by the exhaustive matcher in domain/claim.match.ts.
//
// Model = ClaimBase ∧ exactly one ClaimStatusVariant. History note: this is the
// SNAPSHOT model — a variant carries only the data of the state it is IN, not
// timestamps from states it passed through (e.g. once past `submitted`, the
// claim no longer carries `submittedAt`). A production audit trail would instead
// accumulate those; see notes/state-modeling-patterns.md.
// ─────────────────────────────────────────────────────────────────────────

/** Primary backbone status (notes/claim-model.md §1). Exactly one at a time. */
export type ClaimStatus =
  | 'draft'
  | 'submitted'
  | 'triage'
  | 'needs_info'
  | 'under_review'
  | 'approved'
  | 'paid'
  | 'rejected'
  | 'closed'
  | 'reopened';

/** Parallel sub-state axes (notes/claim-model.md §3). */
export type DocumentsState = 'missing' | 'uploaded' | 'verified' | 'rejected';
export type PaymentState = 'not_started' | 'pending' | 'failed' | 'paid';
export type FraudCheckState = 'idle' | 'running' | 'flagged' | 'cleared';

export type CloseReason = 'paid' | 'rejected' | 'expired';

// ── Always-present data + the §3 parallel sub-state axes ────────────────────
// Orthogonal to the primary status: every claim has documents / fraudCheck /
// payment regardless of where the backbone status sits. We do NOT enumerate the
// 10×4×4×4 product — independent axes stay independent. A status variant may
// NARROW one of these (see `approved` narrowing `documents`).
export type ClaimBase = {
  id: string;
  claimantId: string;
  claimantName: string;
  region: string;
  amount: number;
  lastActivityAt: string;

  documents: DocumentsState;
  fraudCheck: FraudCheckState;
  payment: PaymentState;
};

// ── Status-discriminated variant: each carries EXACTLY its companion data ────
// Ordered along the §1 backbone. Each branch lists ONLY what is true exclusively
// in that state; everything always-true lives in ClaimBase and is added by `&`.
export type ClaimStatusVariant =
  // Ball with the claimant; no companion data yet. (Editability = derived rule
  // #4, computed from status — not a type concern, not modelled here.)
  | { status: 'draft' }

  // §1 "sent for processing" — a submission happened at a time → submittedAt.
  | { status: 'submitted'; submittedAt: string }

  // Intake / assignment step — no state-exclusive data of its own.
  | { status: 'triage' }

  // Blocked pending claimant info — no state-exclusive data of its own.
  | { status: 'needs_info' }

  // #7: "actively adjudicating" is defined by WHO does it → reviewerId required;
  // an under_review claim with no reviewer is unrepresentable. (The invariant
  // reviewerId ≠ claimantId — no self-review — stays a GUARD, not a type.)
  | { status: 'under_review'; reviewerId: string }

  // #1: an approval is an event by a person at a time → approvedAt + approvedBy.
  // #5: the decision rests on verified evidence → `documents` NARROWED to
  //     'verified' (DocumentsState & 'verified' = 'verified'), so approving on
  //     missing/uploaded/rejected docs is unrepresentable.
  | {
      status: 'approved';
      approvedAt: string;
      approvedBy: string;
      documents: 'verified';
    }

  // Execution of the approve decision → paidAt; and the payment axis must read
  // 'paid' (cross-axis narrowing, the same shape as #5 for documents).
  | { status: 'paid'; paidAt: string; payment: 'paid' }

  // A denial is an event with a reason → rejectedAt + rejectionReason (mirrors
  // the approved variant; reason is required for audit).
  | { status: 'rejected'; rejectedAt: string; rejectionReason: string }

  // #8: every closure has a time + a reason → closedAt + closeReason.
  | { status: 'closed'; closedAt: string; closeReason: CloseReason }

  // #10: reopening is exceptional and always has a cause → reopenedAt +
  //      reopenReason; without it the reopen is unauditable.
  | { status: 'reopened'; reopenedAt: string; reopenReason: string };

// The full claim: base ∧ exactly one status variant.
export type Claim = ClaimBase & ClaimStatusVariant;

// ── Exhaustiveness helper ───────────────────────────────────────────────────
// Calling this in a switch's default branch turns "forgot a variant" into a
// COMPILE error: if any case is unhandled, `x` is not `never` and the call fails
// to type-check. Used by domain/claim.match.ts.
export function assertNever(x: never): never {
  throw new Error(`Unexpected claim variant: ${JSON.stringify(x)}`);
}
