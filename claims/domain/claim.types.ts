// ─────────────────────────────────────────────────────────────────────────
// Phase A — INTENTIONALLY NAIVE claim shape.
//
// This is the "before" baseline the whole project is measured against. It is a
// flat record with optional companion fields, so the impossible states from
// notes/claim-model.md §6 are all *representable* here (e.g. status:'approved'
// with no approvedAt, payment:'paid' while status:'draft'). That is by design —
// Phase D replaces this with discriminated unions that make those states
// unrepresentable. Do NOT "fix" this into a union yet.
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

/**
 * Naive flat claim record. Every field lives side by side; companion data
 * (approvedAt, rejectionReason, closeReason, …) is optional, which is exactly
 * what lets invalid combinations exist. ISO date strings (JSON-friendly).
 */
export interface Claim {
  id: string;
  claimantId: string;
  claimantName: string;
  region: string;
  amount: number;

  status: ClaimStatus;

  // parallel sub-states
  documents: DocumentsState;
  fraudCheck: FraudCheckState;
  payment: PaymentState;

  // optional companion data — the source of representable impossible states
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  closeReason?: CloseReason;

  lastActivityAt: string;
}
