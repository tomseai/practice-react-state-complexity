import { describe, it, expect } from 'vitest';
import { createActor } from 'xstate';
import { claimMachine, type ClaimContext } from './claim.machine';
import { TRANSITIONS, type ClaimEventType } from './claim.transitions';
import { type Actor, type Permission } from './claim.guards';
import type { Claim } from './claim.types';

// Faithful-port proof: the XState machine must agree with the hand-rolled §2
// table (claim.transitions.ts) on EVERY (status, event) cell. The table already
// has its own independent matrix test (claim.transitions.test.ts); this asserts
// the machine === that table, so the port introduced no drift.
//
// E2: APPROVE/REJECT now carry ABAC guards, so "legal by status" alone no longer
// fires them — they also need an authorized actor. To verify the pure transition
// GRAPH is unchanged, we run it under a context where every guard PASSES (a fully
// authorized actor + a clean claim). Guard BLOCKING is asserted separately below.

type ClaimStatus = Claim['status'];
const STATUSES = Object.keys(TRANSITIONS) as ClaimStatus[];

// A context where EVERY guard holds: all permissions, in-region, in-limit, fraud
// cleared, not self. Lets the legality graph fire fully now that every
// actor-driven transition is guarded.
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
const PASS_ACTOR: Actor = {
  id: 'reviewer-x',
  permissions: new Set<Permission>(ALL_PERMISSIONS),
  approvalLimit: 1_000_000,
  region: 'EU',
};
const PASS_CLAIM: Claim = {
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
};
const PASS_CTX: ClaimContext = { actor: PASS_ACTOR, claim: PASS_CLAIM };

// Independent restatement of the §2 event vocabulary (not derived from the table).
const EVENTS: ClaimEventType[] = [
  'SUBMIT',
  'START_TRIAGE',
  'REQUEST_INFO',
  'PROVIDE_INFO',
  'START_REVIEW',
  'APPROVE',
  'REJECT',
  'MARK_PAID',
  'CLOSE',
  'REOPEN',
];

/** Where the machine lands when `event` is sent from `status`, under `ctx`. Start
 *  an actor at `status` (restored from a resolved snapshot), send the event, read
 *  the value. Defaults to the all-guards-pass context. */
function machineNext(
  status: ClaimStatus,
  event: ClaimEventType,
  ctx: ClaimContext = PASS_CTX,
): ClaimStatus {
  const snapshot = claimMachine.resolveState({ value: status, context: ctx });
  // `input` is required by the type whenever the machine declares one, even when
  // restoring from a snapshot (the snapshot's context wins at runtime).
  const actor = createActor(claimMachine, { snapshot, input: ctx }).start();
  actor.send({ type: event });
  const value = actor.getSnapshot().value as ClaimStatus;
  actor.stop();
  return value;
}

describe('claimMachine ≡ the §2 transition table', () => {
  it('covers exactly the 10 backbone states', () => {
    expect(STATUSES.length).toBe(10);
  });

  it('agrees with TRANSITIONS on every (status, event) cell', () => {
    for (const status of STATUSES) {
      for (const event of EVENTS) {
        const expected = TRANSITIONS[status][event];
        if (expected) {
          // Legal cell: the machine lands on the table's target.
          expect(machineNext(status, event)).toBe(expected);
        } else {
          // Illegal cell: the event is unhandled, so the machine stays put.
          expect(machineNext(status, event)).toBe(status);
        }
      }
    }
  });

  it('starts in draft', () => {
    const actor = createActor(claimMachine, { input: PASS_CTX }).start();
    expect(actor.getSnapshot().value).toBe('draft');
    actor.stop();
  });
});

describe('claimMachine guards block unauthorized transitions', () => {
  const withActor = (over: Partial<Actor>): ClaimContext => ({
    actor: { ...PASS_ACTOR, ...over },
    claim: PASS_CLAIM,
  });
  const without = (p: Permission): ClaimContext =>
    withActor({ permissions: new Set(ALL_PERMISSIONS.filter((x) => x !== p)) });

  it('hasPermission blocks a permission-only event (no claim:submit → SUBMIT no-ops)', () => {
    expect(machineNext('draft', 'SUBMIT', without('claim:submit'))).toBe('draft');
    // sanity: with the permission it fires
    expect(machineNext('draft', 'SUBMIT')).toBe('submitted');
  });

  it('canApprove blocks an out-of-region approval (APPROVE no-ops, stays under_review)', () => {
    expect(machineNext('under_review', 'APPROVE', withActor({ region: 'US' }))).toBe('under_review');
    expect(machineNext('under_review', 'APPROVE')).toBe('approved');
  });

  it('canApprove blocks an over-limit approval', () => {
    expect(machineNext('under_review', 'APPROVE', withActor({ approvalLimit: 0 }))).toBe(
      'under_review',
    );
  });

  it('canReject blocks rejection without claim:reject (stays under_review)', () => {
    expect(machineNext('under_review', 'REJECT', without('claim:reject'))).toBe('under_review');
    expect(machineNext('under_review', 'REJECT')).toBe('rejected');
  });

  it('MARK_PAID needs no actor permission — it still fires (system/webhook event)', () => {
    // even an actor with NO permissions can't *stop* MARK_PAID: it isn't guarded.
    expect(machineNext('approved', 'MARK_PAID', withActor({ permissions: new Set() }))).toBe('paid');
  });
});
