import { describe, it, expect } from 'vitest';
import type { Claim, ClaimBase, ClaimStatus } from './claim.types';
import {
  type Actor,
  type Permission,
  canApprove,
  canReject,
  canPerform,
  hasPermission,
} from './claim.guards';

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 'reviewer-1',
    permissions: new Set<Permission>(['claim:approve', 'claim:reject']),
    approvalLimit: 10_000,
    region: 'EU',
    ...overrides,
  };
}

// Guards read only ClaimBase fields + status, so this factory builds a valid
// default `under_review` variant and casts when a test overrides `status` to a
// variant whose companion data is irrelevant to authorization. `as Claim` is
// test-only sugar — never do this in app code, where the union must hold.
function claim(overrides: Partial<ClaimBase> & { status?: ClaimStatus } = {}): Claim {
  return {
    id: 'CLM-1',
    claimantId: 'user-x',
    claimantName: 'X',
    region: 'EU',
    amount: 1_000,
    status: 'under_review',
    reviewerId: 'reviewer-1',
    documents: 'verified',
    fraudCheck: 'cleared',
    payment: 'not_started',
    lastActivityAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  } as Claim;
}

describe('canApprove (§4 ABAC)', () => {
  it('allows an authorized, in-scope, in-limit, cleared, non-self approval', () => {
    expect(canApprove(actor(), claim())).toBe(true);
  });

  it('requires the claim:approve permission', () => {
    expect(canApprove(actor({ permissions: new Set<Permission>(['claim:reject']) }), claim())).toBe(false);
  });

  it('blocks amount over the approval limit', () => {
    expect(canApprove(actor({ approvalLimit: 500 }), claim({ amount: 1_000 }))).toBe(false);
  });

  it('blocks a different region (scope)', () => {
    expect(canApprove(actor(), claim({ region: 'US' }))).toBe(false);
  });

  it('blocks a non-cleared fraud check', () => {
    expect(canApprove(actor(), claim({ fraudCheck: 'flagged' }))).toBe(false);
  });

  it('blocks self-approval (actor is the claimant)', () => {
    expect(canApprove(actor({ id: 'user-x' }), claim({ claimantId: 'user-x' }))).toBe(false);
  });
});

describe('canReject (§4 ABAC) — differs from approve', () => {
  it('allows an authorized, in-scope, non-self rejection', () => {
    expect(canReject(actor(), claim())).toBe(true);
  });

  it('requires the claim:reject permission', () => {
    expect(canReject(actor({ permissions: new Set<Permission>(['claim:approve']) }), claim())).toBe(false);
  });

  it('blocks a different region (scope)', () => {
    expect(canReject(actor(), claim({ region: 'US' }))).toBe(false);
  });

  it('blocks self-rejection (actor is the claimant)', () => {
    expect(canReject(actor({ id: 'user-x' }), claim({ claimantId: 'user-x' }))).toBe(false);
  });

  // The whole point of modelling reject separately: these would BLOCK an approve
  // but must NOT block a reject.
  it('allows rejecting a claim over the approval limit (limit gates payout, not denial)', () => {
    expect(canReject(actor({ approvalLimit: 500 }), claim({ amount: 1_000_000 }))).toBe(true);
  });

  it('allows rejecting a fraud-flagged claim', () => {
    expect(canReject(actor(), claim({ fraudCheck: 'flagged' }))).toBe(true);
  });

  it('allows rejecting a perfectly clean claim (rejection is not only for "bad" claims)', () => {
    expect(canReject(actor(), claim({ amount: 1, fraudCheck: 'cleared' }))).toBe(true);
  });
});

describe('hasPermission', () => {
  it('is true when the actor holds the event’s required permission', () => {
    expect(hasPermission(actor(), 'APPROVE')).toBe(true);
    expect(hasPermission(actor(), 'REJECT')).toBe(true);
  });

  it('is false when the permission is missing', () => {
    expect(hasPermission(actor({ permissions: new Set<Permission>() }), 'APPROVE')).toBe(false);
  });

  it('is false for MARK_PAID — a system/webhook event with no actor permission', () => {
    expect(hasPermission(actor(), 'MARK_PAID')).toBe(false);
  });
});

describe('canPerform (legality AND authorization)', () => {
  it('allows a legal, authorized APPROVE (under_review + cleared + in scope)', () => {
    expect(canPerform(actor(), claim({ status: 'under_review' }), 'APPROVE')).toBe(true);
  });

  it('blocks an illegal APPROVE even when the actor is authorized (draft)', () => {
    expect(canPerform(actor(), claim({ status: 'draft' }), 'APPROVE')).toBe(false);
  });

  it('blocks an authorized but out-of-region APPROVE', () => {
    expect(canPerform(actor(), claim({ status: 'under_review', region: 'US' }), 'APPROVE')).toBe(false);
  });

  it('routes REJECT to canReject (legal + authorized)', () => {
    expect(canPerform(actor(), claim({ status: 'under_review' }), 'REJECT')).toBe(true);
  });

  it('allows a permission-only event when legal + permitted (REQUEST_INFO)', () => {
    const handler = actor({ permissions: new Set<Permission>(['claim:request_info']) });
    expect(canPerform(handler, claim({ status: 'under_review' }), 'REQUEST_INFO')).toBe(true);
  });

  it('blocks a permission-only event when the actor lacks that permission', () => {
    // default actor() holds approve/reject only — not request_info
    expect(canPerform(actor(), claim({ status: 'under_review' }), 'REQUEST_INFO')).toBe(false);
  });

  it('blocks MARK_PAID — legal from approved, but no actor holds its permission', () => {
    expect(canPerform(actor(), claim({ status: 'approved' }), 'MARK_PAID')).toBe(false);
  });
});
