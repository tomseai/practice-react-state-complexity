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
  status: 'loading' | 'loaded' | 'approving' | 'saving' | 'error';
  loadError: string | null;
  approveError: string | null;
  // F5: optimistic-concurrency. `version` is the base the next save echoes as
  // If-Match (a TRANSPORT token from the load/save response, not domain state).
  // `draftAmount` is the in-progress edit (form state, also not domain state).
  version: number | null;
  draftAmount: string;
  saveError: string | null;
};

// DRAFT event vocabulary — confirm / refine. Each event is something that
// HAPPENED (past tense for results, *_REQUESTED for user intent).
export type ClaimDetailEvent =
  | { type: 'LOAD_STARTED' }
  | { type: 'LOAD_SUCCEEDED'; claim: Claim; version: number }
  | { type: 'LOAD_FAILED'; error: string }
  | { type: 'APPROVE_REQUESTED' }
  | { type: 'APPROVE_SUCCEEDED'; claim: Claim }
  | { type: 'APPROVE_FAILED'; error: string }
  // F1: a concurrent edit (409). Carries the server's CURRENT claim so we can
  // RECONCILE to it — distinct from APPROVE_FAILED (a retryable error).
  | { type: 'APPROVE_CONFLICT'; claim: Claim }
  // F5: editing the amount (form intent) + the save lifecycle.
  | { type: 'EDIT_AMOUNT'; value: string }
  | { type: 'SAVE_REQUESTED' }
  | { type: 'SAVE_SUCCEEDED'; claim: Claim; version: number }
  | { type: 'SAVE_FAILED'; error: string }
  // F5/F6: a stale save (409). Carries the server's CURRENT claim + version so we
  // RECONCILE (adopt the server value, re-base on its version) instead of
  // clobbering — distinct from SAVE_FAILED (a retryable error).
  | { type: 'SAVE_CONFLICT'; claim: Claim; version: number };

export const initialClaimDetailState: ClaimDetailState = {
  claim: null,
  status: 'loading',
  loadError: null,
  approveError: null,
  version: null,
  draftAmount: '',
  saveError: null,
};

export function claimDetailReducer(
  state: ClaimDetailState,
  event: ClaimDetailEvent,
): ClaimDetailState {
  switch (event.type) {
    case 'LOAD_STARTED':      return { ...state, status: 'loading' };
    // Adopt the loaded claim + its version; seed the edit draft from it.
    case 'LOAD_SUCCEEDED':    return { ...state, claim: event.claim, version: event.version, draftAmount: String(event.claim.amount), status: 'loaded', loadError: null };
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

    // F5: edit the amount draft (form state only — nothing committed yet).
    case 'EDIT_AMOUNT':       return { ...state, draftAmount: event.value };
    case 'SAVE_REQUESTED':    return { ...state, status: 'saving', saveError: null };
    // Committed: adopt the server's echo (claim + new version) and re-seed draft.
    case 'SAVE_SUCCEEDED':    return { ...state, claim: event.claim, version: event.version, draftAmount: String(event.claim.amount), status: 'loaded', saveError: null };
    case 'SAVE_FAILED':       return { ...state, status: 'loaded', saveError: event.error };
    // RECONCILE: the server moved on (another actor / another tab). Adopt its
    // current claim + version (re-base) so the view shows the truth — but KEEP the
    // user's pending draft, so they decide: Save again now overwrites on the fresh
    // version (a CONSENTED, version-safe overwrite — no longer a blind lost
    // update), or they adjust it. The conflict is surfaced, not silently applied.
    case 'SAVE_CONFLICT':     return { ...state, claim: event.claim, version: event.version, status: 'loaded', saveError: `This claim was changed elsewhere (amount is now ${event.claim.amount}). Save again to overwrite with your value, or adjust it.` };

    default:
      return state;
  }
}
