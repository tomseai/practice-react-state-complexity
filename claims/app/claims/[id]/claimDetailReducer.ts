import type { Claim } from '@/domain/claim.types';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE B — your seam: model the claim-detail state as ONE object driven by  ║
// ║  TYPED EVENTS, instead of the scattered useState from Phase A.              ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  Phase A held: claim, isLoading, loadError, isApproving, approveError       ║
// ║  (+ an approveInFlight ref). Here that collapses into one State object and  ║
// ║  one reducer. The component will stop calling setX(...) and instead         ║
// ║  `dispatch({ type: 'APPROVE_SUCCEEDED', claim })` etc.                      ║
// ║                                                                            ║
// ║  The reducer is PURE: it only maps (state, event) → next state. The async   ║
// ║  work (fetch) stays in the component; it dispatches events describing what  ║
// ║  HAPPENED. As you write the switch, notice it starts to read like a state   ║
// ║  machine — that's the Phase B point (and the bridge to Phase C/E).          ║
// ║                                                                            ║
// ║  State + Event below are a DRAFT proposal — your modeling call: rename,     ║
// ║  split, or merge. Then WRITE THE REDUCER CASES (left as TODO).              ║
// ╚══════════════════════════════════════════════════════════════════════════╝

export type ClaimDetailState = {
  claim: Claim | null;
  // One status instead of separate isLoading / isApproving booleans. (A true
  // discriminated union over status comes in Phase D — keep it a plain field here.)
  status: 'loading' | 'loaded' | 'approving' | 'error';
  loadError: string | null;
  approveError: string | null;
};

// DRAFT event vocabulary — confirm / refine. Each event is something that
// HAPPENED (past tense for results, *_REQUESTED for user intent).
export type ClaimDetailEvent =
  | { type: 'LOAD_STARTED' }
  | { type: 'LOAD_SUCCEEDED'; claim: Claim }
  | { type: 'LOAD_FAILED'; error: string }
  | { type: 'APPROVE_REQUESTED' }
  | { type: 'APPROVE_SUCCEEDED'; claim: Claim }
  | { type: 'APPROVE_FAILED'; error: string }
  // F1: a concurrent edit (409). Carries the server's CURRENT claim so we can
  // RECONCILE to it — distinct from APPROVE_FAILED (a retryable error).
  | { type: 'APPROVE_CONFLICT'; claim: Claim };

export const initialClaimDetailState: ClaimDetailState = {
  claim: null,
  status: 'loading',
  loadError: null,
  approveError: null,
};

export function claimDetailReducer(
  state: ClaimDetailState,
  event: ClaimDetailEvent,
): ClaimDetailState {
  switch (event.type) {
    case 'LOAD_STARTED':      return { ...state, status: 'loading' };
    case 'LOAD_SUCCEEDED':    return { ...state, claim: event.claim, status: 'loaded', loadError: null };
    case 'LOAD_FAILED':       return { ...state, status: 'error', loadError: event.error };
    case 'APPROVE_REQUESTED': return { ...state, status: 'approving', approveError: null };
    // Both success and failure leave 'approving' for 'loaded' (the claim stays
    // viewable). Because every approve outcome lands in the same status, the
    // "stuck flag" (#2) is structurally hard to reintroduce here. 'error' is now
    // reserved for a failed LOAD only.
    case 'APPROVE_SUCCEEDED': return { ...state, claim: event.claim, status: 'loaded', approveError: null };
    case 'APPROVE_FAILED':    return { ...state, status: 'loaded', approveError: event.error };
    // RECONCILE: yield to the server's authority — adopt its current claim so the
    // view stops showing the stale state; surface why. Re-approve is now gated by
    // the (reconciled) status, so it can't loop on the conflict.
    case 'APPROVE_CONFLICT':  return { ...state, claim: event.claim, status: 'loaded', approveError: 'This claim was changed by another reviewer.' };

    default:
      return state;
  }
}
