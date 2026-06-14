import type { Claim } from '@/domain/claim.types';

// Seed claims. Each is now a discriminated-union variant (Phase D): it carries
// exactly its status's companion data and nothing else. Snapshot model — past
// timestamps like `submittedAt` are not retained once the claim moves on (none
// of these seeds sit in `submitted`, so none carry it). A few sit in
// `under_review` with verified documents + cleared fraud so the approve
// transition is meaningful; the rest are scattered for list-view variety.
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
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-28T14:03:00.000Z',
  },
  {
    id: 'CLM-1002',
    claimantId: 'user-ben',
    claimantName: 'Ben Tran',
    region: 'EU',
    amount: 12400,
    status: 'under_review',
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-29T08:55:00.000Z',
  },
  {
    id: 'CLM-1003',
    claimantId: 'user-chen',
    claimantName: 'Chen Wu',
    region: 'APAC',
    amount: 640,
    status: 'under_review',
    reviewerId: 'reviewer-jin',
    documents: 'uploaded',
    fraudCheck: 'running',
    payment: 'not_started',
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
    lastActivityAt: '2026-05-26T09:45:00.000Z',
  },
  {
    id: 'CLM-1006',
    claimantId: 'user-fay',
    claimantName: 'Fay Singh',
    region: 'APAC',
    amount: 5400,
    status: 'approved',
    approvedAt: '2026-05-24T15:22:00.000Z',
    approvedBy: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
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
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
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
    reviewerId: 'reviewer-jin',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-28T11:15:00.000Z',
  },
  // Async-chaos fixture (Phase F / F1): approvable locally, but its approve
  // returns 409 — another reviewer changed the claim first (see APPROVE_CONFLICTS
  // in lib/mocks/handlers.ts). Concurrent-edit / optimism-vs-authority scenario.
  {
    id: 'CLM-7700',
    claimantId: 'user-iris',
    claimantName: 'Iris Ksiba',
    region: 'EU',
    amount: 3300,
    status: 'under_review',
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-29T12:00:00.000Z',
  },
  // Async-chaos fixture (Phase F / F5): editable (under_review). Used to exercise
  // optimistic concurrency — a stale amount edit (server advanced while offline,
  // or another tab wrote first) must reconcile, not clobber. No special handler
  // branch; it rides the generic PATCH + version check.
  {
    id: 'CLM-2200',
    claimantId: 'user-lena',
    claimantName: 'Lena Marsh',
    region: 'EU',
    amount: 5000,
    status: 'under_review',
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-29T15:00:00.000Z',
  },
  // Async-chaos fixture (Phase F / F4): approvable locally, but its approve loses
  // the FIRST response (a timeout). The client retries — and a keyless retry
  // re-applies the transition (see RETRY_LOST_RESPONSE in lib/mocks/handlers.ts).
  // Retry / idempotency scenario.
  {
    id: 'CLM-3300',
    claimantId: 'user-kael',
    claimantName: 'Kael Roth',
    region: 'EU',
    amount: 1990,
    status: 'under_review',
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-29T14:00:00.000Z',
  },
  // Async-chaos fixture (Phase F / F3): approvable locally, but the session
  // expires mid-transition — its approve returns 401 (see SESSION_EXPIRED in
  // lib/mocks/handlers.ts). Distinct from 409/500: not the claim, not the
  // request — the credential. Re-auth, don't retry/reconcile.
  {
    id: 'CLM-4010',
    claimantId: 'user-jana',
    claimantName: 'Jana Polk',
    region: 'EU',
    amount: 2600,
    status: 'under_review',
    reviewerId: 'reviewer-mara',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-05-29T13:00:00.000Z',
  },
];

/** A fresh deep copy of the seed — handlers mutate their own store, not this. */
export function freshSeed(): Claim[] {
  return seedClaims.map((c) => ({ ...c }));
}
