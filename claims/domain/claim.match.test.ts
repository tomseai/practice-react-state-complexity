import { describe, it, expect } from 'vitest';
import type { Claim, ClaimBase } from './claim.model.draft';
import { summarizeClaim } from './claim.match';

const BASE: ClaimBase = {
  id: 'CLM-1',
  claimantId: 'user-x',
  claimantName: 'X',
  region: 'EU',
  amount: 1_000,
  lastActivityAt: '2026-06-01T00:00:00.000Z',
  documents: 'uploaded',
  fraudCheck: 'cleared',
  payment: 'not_started',
};

// Constructing these forces a valid variant shape — the union won't let a test
// build, say, an `approved` claim with no approvedAt. That is the point.
const SAMPLES: Claim[] = [
  { ...BASE, status: 'draft' },
  { ...BASE, status: 'submitted', submittedAt: '2026-06-02T00:00:00.000Z' },
  { ...BASE, status: 'triage' },
  { ...BASE, status: 'needs_info' },
  { ...BASE, status: 'under_review', reviewerId: 'rev-1' },
  {
    ...BASE,
    status: 'approved',
    approvedAt: '2026-06-03T00:00:00.000Z',
    approvedBy: 'rev-1',
    documents: 'verified',
  },
  { ...BASE, status: 'paid', paidAt: '2026-06-04T00:00:00.000Z', payment: 'paid' },
  {
    ...BASE,
    status: 'rejected',
    rejectedAt: '2026-06-03T00:00:00.000Z',
    rejectionReason: 'insufficient evidence',
  },
  { ...BASE, status: 'closed', closedAt: '2026-06-05T00:00:00.000Z', closeReason: 'paid' },
  {
    ...BASE,
    status: 'reopened',
    reopenedAt: '2026-06-06T00:00:00.000Z',
    reopenReason: 'new evidence',
  },
];

describe('summarizeClaim — exhaustive matcher', () => {
  it('produces a non-empty summary for every one of the 10 variants', () => {
    for (const claim of SAMPLES) {
      expect(summarizeClaim(claim).length).toBeGreaterThan(0);
    }
  });

  it('reads variant-specific companion data after narrowing', () => {
    const approved = SAMPLES.find((c) => c.status === 'approved')!;
    expect(summarizeClaim(approved)).toContain('rev-1');

    const closed = SAMPLES.find((c) => c.status === 'closed')!;
    expect(summarizeClaim(closed)).toContain('paid');
  });

  it('covers all 10 backbone statuses (no variant left unsampled)', () => {
    expect(new Set(SAMPLES.map((c) => c.status)).size).toBe(10);
  });
});
