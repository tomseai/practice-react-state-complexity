import type { Claim } from '@/domain/claim.types';

// Seed claims for Phase A. A few sit in `under_review` with verified documents
// and a cleared fraud check, so the approve transition is meaningful. Others are
// scattered across the lifecycle to give the list view variety.
//
// Dates are fixed ISO strings (no Date.now()) so the seed is deterministic.
export const seedClaims: Claim[] = [
  {
    id: 'CLM-1001',
    claimantId: 'user-aria',
    claimantName: 'Aria Holt',
    region: 'EU',
    amount: 1850,
    status: 'under_review',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    submittedAt: '2026-05-20T09:12:00.000Z',
    lastActivityAt: '2026-05-28T14:03:00.000Z',
  },
  {
    id: 'CLM-1002',
    claimantId: 'user-ben',
    claimantName: 'Ben Tran',
    region: 'EU',
    amount: 12400,
    status: 'under_review',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    submittedAt: '2026-05-22T11:40:00.000Z',
    lastActivityAt: '2026-05-29T08:55:00.000Z',
  },
  {
    id: 'CLM-1003',
    claimantId: 'user-chen',
    claimantName: 'Chen Wu',
    region: 'APAC',
    amount: 640,
    status: 'under_review',
    documents: 'uploaded',
    fraudCheck: 'running',
    payment: 'not_started',
    submittedAt: '2026-05-25T16:20:00.000Z',
    lastActivityAt: '2026-05-30T10:10:00.000Z',
  },
  {
    id: 'CLM-1004',
    claimantId: 'user-dia',
    claimantName: 'Dia Novak',
    region: 'EU',
    amount: 3200,
    status: 'triage',
    documents: 'uploaded',
    fraudCheck: 'idle',
    payment: 'not_started',
    submittedAt: '2026-05-27T07:05:00.000Z',
    lastActivityAt: '2026-05-27T07:05:00.000Z',
  },
  {
    id: 'CLM-1005',
    claimantId: 'user-eli',
    claimantName: 'Eli Fox',
    region: 'US',
    amount: 9100,
    status: 'needs_info',
    documents: 'missing',
    fraudCheck: 'idle',
    payment: 'not_started',
    submittedAt: '2026-05-18T13:30:00.000Z',
    lastActivityAt: '2026-05-26T09:45:00.000Z',
  },
  {
    id: 'CLM-1006',
    claimantId: 'user-fay',
    claimantName: 'Fay Singh',
    region: 'APAC',
    amount: 5400,
    status: 'approved',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    submittedAt: '2026-05-15T10:00:00.000Z',
    approvedAt: '2026-05-24T15:22:00.000Z',
    approvedBy: 'reviewer-mara',
    lastActivityAt: '2026-05-24T15:22:00.000Z',
  },
  // Async-chaos fixture (bug #2): approvable in the UI, but its approve always
  // fails server-side (see APPROVE_FAILS in lib/mocks/handlers.ts).
  {
    id: 'CLM-5500',
    claimantId: 'user-gus',
    claimantName: 'Gus Meyer',
    region: 'EU',
    amount: 2750,
    status: 'under_review',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    submittedAt: '2026-05-21T10:00:00.000Z',
    lastActivityAt: '2026-05-29T09:00:00.000Z',
  },
  // Async-chaos fixture (bug #3): its GET is slow (2s, see SLOW_LOAD in
  // lib/mocks/handlers.ts), so a newer fast load can be clobbered by this one.
  {
    id: 'CLM-9001',
    claimantId: 'user-hana',
    claimantName: 'Hana Park',
    region: 'APAC',
    amount: 4300,
    status: 'under_review',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    submittedAt: '2026-05-19T08:30:00.000Z',
    lastActivityAt: '2026-05-28T11:15:00.000Z',
  },
];

/** A fresh deep copy of the seed — handlers mutate their own store, not this. */
export function freshSeed(): Claim[] {
  return seedClaims.map((c) => ({ ...c }));
}
