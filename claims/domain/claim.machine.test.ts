import { describe, it, expect } from 'vitest';
import { createActor, SimulatedClock } from 'xstate';
import {
  claimMachine,
  type ClaimContext,
  type ClaimMachineEvent,
  INACTIVITY_MS,
} from './claim.machine';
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
  // The machine is parallel now, so its value is an object keyed by region. We
  // restore the backbone region to `status` and read it back after the event.
  // fraudCheck starts 'cleared' so the E3b cross-region APPROVE guard passes and
  // the legality graph is fully exercised (guard blocking is tested separately).
  const snapshot = claimMachine.resolveState({
    value: { backbone: status, fraudCheck: 'cleared' },
    context: ctx,
  });
  // `input` is required by the type whenever the machine declares one, even when
  // restoring from a snapshot (the snapshot's context wins at runtime).
  const actor = createActor(claimMachine, { snapshot, input: ctx }).start();
  actor.send({ type: event });
  const value = (actor.getSnapshot().value as { backbone: ClaimStatus }).backbone;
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

  it('starts with backbone in draft (and the sub-state regions at their initials)', () => {
    const actor = createActor(claimMachine, { input: PASS_CTX }).start();
    const value = actor.getSnapshot().value as { backbone: ClaimStatus; fraudCheck: string };
    expect(value.backbone).toBe('draft');
    expect(value.fraudCheck).toBe('idle');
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

describe('claimMachine parallel sub-state regions (§3)', () => {
  // Drive a fresh actor through a sequence of events; return the whole parallel
  // value object { backbone, fraudCheck, documents, payment }.
  function runEvents(types: ClaimMachineEvent['type'][]): Record<string, string> {
    const actor = createActor(claimMachine, { input: PASS_CTX }).start();
    for (const type of types) actor.send({ type });
    const value = actor.getSnapshot().value as Record<string, string>;
    actor.stop();
    return value;
  }

  it('documents axis: missing → uploaded → verified / rejected → uploaded', () => {
    expect(runEvents(['UPLOAD']).documents).toBe('uploaded');
    expect(runEvents(['UPLOAD', 'VERIFY']).documents).toBe('verified');
    expect(runEvents(['UPLOAD', 'REJECT_DOC']).documents).toBe('rejected');
    expect(runEvents(['UPLOAD', 'REJECT_DOC', 'RE_UPLOAD']).documents).toBe('uploaded');
  });

  it('payment axis: not_started → pending → paid / failed → pending', () => {
    expect(runEvents(['START_PAYMENT']).payment).toBe('pending');
    expect(runEvents(['START_PAYMENT', 'PAYMENT_OK']).payment).toBe('paid');
    expect(runEvents(['START_PAYMENT', 'PAYMENT_FAILED']).payment).toBe('failed');
    expect(runEvents(['START_PAYMENT', 'PAYMENT_FAILED', 'RETRY']).payment).toBe('pending');
  });

  it('fraud_check axis: idle → running → cleared / flagged', () => {
    expect(runEvents(['START_CHECK']).fraudCheck).toBe('running');
    expect(runEvents(['START_CHECK', 'CLEARED']).fraudCheck).toBe('cleared');
    expect(runEvents(['START_CHECK', 'FLAGGED']).fraudCheck).toBe('flagged');
  });

  it('the axes are orthogonal — each advances on its own clock, independent of the others', () => {
    // a sub-state event leaves the backbone untouched, and vice versa
    expect(runEvents(['UPLOAD']).backbone).toBe('draft');
    expect(runEvents(['SUBMIT']).documents).toBe('missing');

    // three clocks ticking at once in one machine
    const v = runEvents(['SUBMIT', 'UPLOAD', 'START_CHECK']);
    expect(v.backbone).toBe('submitted');
    expect(v.documents).toBe('uploaded');
    expect(v.fraudCheck).toBe('running');
    expect(v.payment).toBe('not_started');
  });
});

describe('claimMachine E3b — APPROVE reads fraud from the REGION (cross-region guard)', () => {
  const backboneOf = (actor: { getSnapshot(): { value: unknown } }): string =>
    (actor.getSnapshot().value as { backbone: string }).backbone;

  // Start under_review with a given fraudCheck region state; PASS_CTX's claim
  // says fraudCheck:'cleared', so any blocking here is the REGION, not context.
  function actorAt(fraud: 'idle' | 'running' | 'cleared' | 'flagged') {
    const snapshot = claimMachine.resolveState({
      value: { backbone: 'under_review', fraudCheck: fraud },
      context: PASS_CTX,
    });
    return createActor(claimMachine, { snapshot, input: PASS_CTX }).start();
  }

  it('blocks APPROVE when the fraud REGION is flagged — even though context.claim says cleared', () => {
    const a = actorAt('flagged');
    a.send({ type: 'APPROVE' });
    expect(backboneOf(a)).toBe('under_review'); // region is authoritative now
    a.stop();
  });

  it('blocks APPROVE while the fraud REGION has not reached cleared (idle)', () => {
    const a = actorAt('idle');
    a.send({ type: 'APPROVE' });
    expect(backboneOf(a)).toBe('under_review');
    a.stop();
  });

  it('allows APPROVE once the fraud REGION is cleared', () => {
    const a = actorAt('cleared');
    a.send({ type: 'APPROVE' });
    expect(backboneOf(a)).toBe('approved');
    a.stop();
  });

  it('cross-region flow: APPROVE fires only after the fraud region transitions to cleared by events', () => {
    const a = actorAt('idle');
    a.send({ type: 'APPROVE' });
    expect(backboneOf(a)).toBe('under_review'); // blocked: fraud not cleared yet
    a.send({ type: 'START_CHECK' });
    a.send({ type: 'CLEARED' }); // fraud region → cleared
    a.send({ type: 'APPROVE' });
    expect(backboneOf(a)).toBe('approved'); // now the cross-region guard passes
    a.stop();
  });
});

describe('claimMachine E4 — temporal auto-archive (§5, after)', () => {
  const backboneOf = (actor: { getSnapshot(): { value: unknown } }): string =>
    (actor.getSnapshot().value as { backbone: string }).backbone;
  const regionOf = (actor: { getSnapshot(): { value: unknown } }, region: string): string =>
    (actor.getSnapshot().value as Record<string, string>)[region]!;

  // XState's SimulatedClock drives delayed transitions without real setTimeout —
  // which matters here: a real timer can't even hold INACTIVITY_MS (90 days >
  // setTimeout's ~24.8-day cap; it overflows and fires almost immediately — see
  // the machine note / xstate-when-not-to). The clock verifies the LOGIC; the
  // overflow is a real-clock limitation documented separately.
  function startWithClock() {
    const clock = new SimulatedClock();
    const actor = createActor(claimMachine, { input: PASS_CTX, clock }).start();
    return { actor, clock };
  }

  it('an idle draft auto-archives to closed after the inactivity timeout', () => {
    const { actor, clock } = startWithClock();
    expect(backboneOf(actor)).toBe('draft');
    clock.increment(INACTIVITY_MS);
    expect(backboneOf(actor)).toBe('closed');
    actor.stop();
  });

  it('does NOT auto-archive before the timeout elapses', () => {
    const { actor, clock } = startWithClock();
    clock.increment(INACTIVITY_MS - 1);
    expect(backboneOf(actor)).toBe('draft');
    actor.stop();
  });

  it('leaving the state cancels its timer — SUBMIT before the timeout means no auto-archive', () => {
    const { actor, clock } = startWithClock();
    clock.increment(INACTIVITY_MS / 2);
    actor.send({ type: 'SUBMIT' }); // → submitted; the draft timer is cancelled on exit
    expect(backboneOf(actor)).toBe('submitted');
    clock.increment(INACTIVITY_MS / 2);
    expect(backboneOf(actor)).toBe('submitted'); // draft's auto-archive never fired
    actor.stop();
  });

  it('LIMITATION (option A): sub-state activity does NOT reset the backbone timer', () => {
    const { actor, clock } = startWithClock();
    clock.increment(INACTIVITY_MS / 2);
    actor.send({ type: 'UPLOAD' }); // documents axis advances; backbone stays draft, no re-entry
    expect(backboneOf(actor)).toBe('draft');
    expect(regionOf(actor, 'documents')).toBe('uploaded');
    clock.increment(INACTIVITY_MS / 2); // 90d total in draft → fires
    expect(backboneOf(actor)).toBe('closed'); // the upload did NOT keep the claim alive
    actor.stop();
  });
});
