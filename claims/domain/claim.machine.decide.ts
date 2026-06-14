import { claimMachine } from './claim.machine';
import type { Claim } from './claim.types';
import type { ClaimEventType } from './claim.transitions';
import type { Actor } from './claim.guards';

// Phase E6 (option B): the machine is the UI's decision oracle, the request
// lifecycle stays in the component. Given a persisted claim, REHYDRATE a machine
// snapshot from it — backbone status AND all §3 axes, because APPROVE reads fraud
// from the fraudCheck REGION (E3b), so restoring only the status would leave that
// region at its 'idle' initial and wrongly block APPROVE. Then ask `.can(event)`.
//
// This replaces the hand-routed canPerform in the UI with the SAME machine
// (transition graph + guards) answering the question. No live actor is created —
// the machine is a pure function of the claim + actor, so UI/request state and
// domain-machine state never get mixed (the claim/reducer stays the single source).
export function canFireOnMachine(
  claim: Claim,
  actor: Actor,
  event: ClaimEventType,
): boolean {
  const snapshot = claimMachine.resolveState({
    value: {
      backbone: claim.status,
      documents: claim.documents,
      payment: claim.payment,
      fraudCheck: claim.fraudCheck,
    },
    context: { claim, actor },
  });
  return snapshot.can({ type: event });
}
