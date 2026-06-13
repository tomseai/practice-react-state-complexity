// ─────────────────────────────────────────────────────────────────────────
// Phase D — DISCRIMINATED-UNION claim model (DRAFT / user-led modelling).
//
// This is the "after" that replaces the naive flat `Claim` in claim.types.ts.
// Goal: make the §6 TYPE-tagged impossible states UNREPRESENTABLE (not caught
// at runtime). Those are #1, #5, #7, #8, #10. The guard/invariant ones (#6, #9)
// and the derived rule (#4) are NOT a type concern and stay where they are.
//
// While this file is a draft it lives SEPARATELY so claim.types.ts consumers
// keep compiling. Once the union is agreed we migrate consumers and fold this
// into claim.types.ts (deleting the flat interface).
//
//   MODELLING DONE (user-led): all 10 variants below, reviewed cell-by-cell
//   against §6. Next: exhaustive switch/never matcher + migrate consumers, then
//   fold into claim.types.ts and delete the flat interface.
// ─────────────────────────────────────────────────────────────────────────

import type {
  ClaimStatus,
  DocumentsState,
  FraudCheckState,
  PaymentState,
  CloseReason,
} from './claim.types';

// Re-exported so the sub-state axes stay defined in one place during the draft.
export type {
  ClaimStatus,
  DocumentsState,
  FraudCheckState,
  PaymentState,
  CloseReason,
};

// ── Always-present data + the §3 parallel sub-state axes ────────────────────
// These are ORTHOGONAL to the primary status: every claim has documents /
// fraudCheck / payment regardless of where the backbone status sits. A status
// variant may NARROW one of these (see `approved` narrowing `documents`).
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
// Discriminant = `status`. Companion fields that the naive type made optional
// become REQUIRED on the variant that needs them — so "approved with no
// approvedAt" can no longer be constructed.
// Ordered along the §1 backbone (draft → … → closed → reopened). Each branch
// lists ONLY what is true exclusively in that state; everything always-true
// (identity, amount, the parallel axes) lives in ClaimBase and is added by `&`.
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

// ── The full claim: base ∧ exactly one status variant ───────────────────────
export type Claim = ClaimBase & ClaimStatusVariant;

// ── Exhaustiveness helper (used by the step-2 matcher) ──────────────────────
// Calling this in a switch's default branch turns "forgot a variant" into a
// COMPILE error: if any case is unhandled, `x` is not `never` and the call
// fails to type-check.
export function assertNever(x: never): never {
  throw new Error(`Unexpected claim variant: ${JSON.stringify(x)}`);
}
