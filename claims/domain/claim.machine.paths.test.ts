import { describe, it, expect } from 'vitest';
import { getShortestPaths } from '@xstate/graph';
import { claimMachine, type ClaimContext } from './claim.machine';
import { type Actor, type Permission } from './claim.guards';
import type { Claim } from './claim.types';

// E5 — the machine as a TEST GENERATOR. @xstate/graph walks the machine's own
// definition (no hand-written driving) and yields paths. We run it under an
// all-guards-pass context so the full graph is reachable.

type ClaimStatus = Claim['status'];

const ALL_PERMISSIONS: Permission[] = [
  'claim:submit',
  'claim:triage',
  'claim:request_info',
  'claim:provide_info',
  'claim:review',
  'claim:approve',
  'claim:reject',
  'claim:close',
  'claim:reopen',
];
const PASS_CTX: ClaimContext = {
  actor: {
    id: 'reviewer-x',
    permissions: new Set<Permission>(ALL_PERMISSIONS),
    approvalLimit: 1_000_000,
    region: 'EU',
  },
  claim: {
    id: 'CLM-T',
    claimantId: 'user-y',
    claimantName: 'Y',
    region: 'EU',
    amount: 1,
    lastActivityAt: '2026-06-01T00:00:00.000Z',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    status: 'under_review',
    reviewerId: 'reviewer-x',
  },
};

const backboneOf = (value: unknown): ClaimStatus =>
  (value as { backbone: ClaimStatus }).backbone;

describe('claimMachine E5 — @xstate/graph (machine as test generator)', () => {
  it('every backbone status is reachable (coverage derived from the graph)', () => {
    const paths = getShortestPaths(claimMachine, { input: PASS_CTX });
    const reached = new Set(paths.map((p) => backboneOf(p.state.value)));
    for (const status of [
      'draft',
      'submitted',
      'triage',
      'needs_info',
      'under_review',
      'approved',
      'paid',
      'rejected',
      'closed',
      'reopened',
    ] as ClaimStatus[]) {
      expect(reached.has(status)).toBe(true);
    }
  });

  it('generates a concrete event sequence to reach paid (a ready-made scenario)', () => {
    const [toPaid] = getShortestPaths(claimMachine, {
      input: PASS_CTX,
      toState: (s) => backboneOf(s.value) === 'paid',
    });
    expect(toPaid).toBeDefined();
    const events = toPaid!.steps.map((step) => step.event.type).filter(Boolean);
    // paid is only reachable via the decision path: … → under_review → approved → paid
    expect(events).toContain('APPROVE');
    expect(events).toContain('MARK_PAID');
  });
});
