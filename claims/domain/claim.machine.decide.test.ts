import { describe, it, expect } from 'vitest';
import { canFireOnMachine } from './claim.machine.decide';
import { type Actor, type Permission } from './claim.guards';
import type { Claim } from './claim.types';

const ALL: Permission[] = [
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

const actor: Actor = {
  id: 'reviewer-x',
  permissions: new Set<Permission>(ALL),
  approvalLimit: 1_000_000,
  region: 'EU',
};

function claim(overrides: Partial<Claim> = {}): Claim {
  return {
    id: 'CLM-1',
    claimantId: 'user-y',
    claimantName: 'Y',
    region: 'EU',
    amount: 1_000,
    lastActivityAt: '2026-06-01T00:00:00.000Z',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    status: 'under_review',
    reviewerId: 'reviewer-x',
    ...overrides,
  } as Claim;
}

describe('canFireOnMachine — the machine as the UI decision oracle (E6)', () => {
  it('allows APPROVE for an under_review, cleared, in-scope claim', () => {
    expect(canFireOnMachine(claim(), actor, 'APPROVE')).toBe(true);
  });

  it('blocks APPROVE when illegal from status (draft)', () => {
    expect(canFireOnMachine(claim({ status: 'draft' }), actor, 'APPROVE')).toBe(false);
  });

  it('blocks APPROVE when the fraud axis is rehydrated to flagged (region is authoritative)', () => {
    // Proves the rehydration: fraud comes from the restored fraudCheck REGION, so
    // a flagged claim must block APPROVE (not silently pass).
    expect(canFireOnMachine(claim({ fraudCheck: 'flagged' }), actor, 'APPROVE')).toBe(false);
  });

  it('blocks APPROVE out of region / over limit (authority from context)', () => {
    expect(canFireOnMachine(claim({ region: 'US' }), actor, 'APPROVE')).toBe(false);
    expect(canFireOnMachine(claim({ amount: 10_000_000 }), actor, 'APPROVE')).toBe(false);
  });
});
