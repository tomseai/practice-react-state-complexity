import { describe, it, expect } from 'vitest';
import { createActor } from 'xstate';
import { claimMachine } from './claim.machine';
import { TRANSITIONS, type ClaimEventType } from './claim.transitions';
import type { ClaimStatus } from './claim.types';

// Faithful-port proof: the XState machine must agree with the hand-rolled §2
// table (claim.transitions.ts) on EVERY (status, event) cell. The table already
// has its own independent matrix test (claim.transitions.test.ts); this asserts
// the machine === that table, so the port introduced no drift.

const STATUSES = Object.keys(TRANSITIONS) as ClaimStatus[];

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

/** Where the machine lands when `event` is sent from `status`. Start an actor at
 *  `status` (restored from a resolved snapshot), send the event, read the value. */
function machineNext(status: ClaimStatus, event: ClaimEventType): ClaimStatus {
  const snapshot = claimMachine.resolveState({ value: status });
  const actor = createActor(claimMachine, { snapshot }).start();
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
    const actor = createActor(claimMachine).start();
    expect(actor.getSnapshot().value).toBe('draft');
    actor.stop();
  });
});
