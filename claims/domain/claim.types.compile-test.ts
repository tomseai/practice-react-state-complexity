// ─────────────────────────────────────────────────────────────────────────
// Phase D — COMPILE-TIME LOCK for the discriminated-union claim model.
//
// This file has no runtime tests; it is verified by `tsc --noEmit`. It is the
// type-level analogue of the Phase C transition test matrix: it pins down that
// the §6 TYPE-tagged impossible states (#1, #5, #7, #8, #10) cannot even be
// CONSTRUCTED. Each `@ts-expect-error` asserts that the line below it fails to
// type-check; if someone loosens the model so the error disappears, tsc fails
// with "unused @ts-expect-error" — the lock breaks loudly. Excluded from vitest
// (filename is *.compile-test.ts, not *.test.ts).
// ─────────────────────────────────────────────────────────────────────────

import type { Claim, ClaimBase } from './claim.model.draft';

// Always-present fields, reused across constructions. Typed as ClaimBase so the
// status-specific bits are what each case below is really testing.
const BASE: ClaimBase = {
  id: 'CLM-1',
  claimantId: 'user-x',
  claimantName: 'X',
  region: 'EU',
  amount: 1_000,
  lastActivityAt: '2026-06-01T00:00:00.000Z',
  documents: 'verified',
  fraudCheck: 'cleared',
  payment: 'not_started',
};

// ── Positive controls — valid claims MUST construct ─────────────────────────
const okDraft: Claim = { ...BASE, status: 'draft' };
const okUnderReview: Claim = { ...BASE, status: 'under_review', reviewerId: 'rev-1' };
const okApproved: Claim = {
  ...BASE,
  status: 'approved',
  approvedAt: '2026-06-02T00:00:00.000Z',
  approvedBy: 'rev-1',
  documents: 'verified',
};
const okClosed: Claim = {
  ...BASE,
  status: 'closed',
  closedAt: '2026-06-03T00:00:00.000Z',
  closeReason: 'paid',
};

// ── §6 impossible states — each MUST fail to type-check ─────────────────────

// #1 — approved with no approvedAt / approvedBy.
// @ts-expect-error approved must carry approvedAt + approvedBy
const bad1: Claim = { ...BASE, status: 'approved', documents: 'verified' };

// #5 — approved while documents ≠ verified.
// @ts-expect-error approved narrows documents to 'verified'
const bad5: Claim = {
  ...BASE,
  status: 'approved',
  approvedAt: 't',
  approvedBy: 'rev-1',
  documents: 'uploaded',
};

// #7 — under_review with no reviewerId.
// @ts-expect-error under_review must carry reviewerId
const bad7: Claim = { ...BASE, status: 'under_review' };

// #8 — closed with no closeReason.
// @ts-expect-error closed must carry closeReason (and closedAt)
const bad8: Claim = { ...BASE, status: 'closed', closedAt: 't' };

// #10 — reopened with no reopenReason.
// @ts-expect-error reopened must carry reopenReason (and reopenedAt)
const bad10: Claim = { ...BASE, status: 'reopened', reopenedAt: 't' };

// ── Narrowing discipline — companion fields don't exist without narrowing ───
function accessRule(claim: Claim): void {
  // @ts-expect-error approvedAt exists only on the approved variant
  claim.approvedAt;
  if (claim.status === 'approved') {
    claim.approvedAt; // ok: narrowed to the approved variant
  }
}

// Touch the bindings so "declared but never read" doesn't mask the real asserts.
export const _compileTestRefs = [
  okDraft,
  okUnderReview,
  okApproved,
  okClosed,
  bad1,
  bad5,
  bad7,
  bad8,
  bad10,
  accessRule,
];
