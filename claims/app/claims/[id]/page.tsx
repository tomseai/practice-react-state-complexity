'use client';

import { useEffect, useReducer, useRef } from 'react';
import { useParams } from 'next/navigation';
import {
  getClaim,
  approveClaim,
  updateClaimAmount,
  ClaimConflictError,
  SessionExpiredError,
} from '@/lib/api';
import { canFireOnMachine } from '@/domain/claim.machine.decide';
import { CURRENT_ACTOR } from '@/lib/current-actor';
import { useSession } from '@/lib/session';
import { ClaimDetailView } from '../_components/ClaimDetailView';
import { claimDetailReducer, initialClaimDetailState } from './claimDetailReducer';

// Phase B: one state object + typed events via useReducer (claimDetailReducer.ts).
// Phase E6 (option B): whether Approve is allowed is decided by the XSTATE MACHINE
// (canFireOnMachine rehydrates a snapshot from the claim and asks `.can('APPROVE')`)
// — replacing the Phase C canPerform. The machine owns the DECISION; the async
// request lifecycle (load / approve / loading / error / double-fire) stays here in
// the component — the two are kept separate, not merged into one machine.
export default function ClaimDetailPage() {
  const params = useParams<{ id: string }>();

  const [state, dispatch] = useReducer(claimDetailReducer, initialClaimDetailState);

  // F3: the app-level session layer (NOT domain state). The page only READS it —
  // gates actions on `expired` and keys its reload off `epoch`.
  const session = useSession();

  // Synchronous double-fire guard — still needed: a same-task double-click beats
  // any render-driven state, so it beats a dispatched event too.
  const approveInFlight = useRef(false);

  // Load the claim. Aborts on id change / unmount so a stale result can't land (#3).
  // Re-runs on session.epoch too: after a re-auth we RELOAD from the server rather
  // than trust the stale in-memory snapshot from before the session gap (F3).
  useEffect(() => {
    if (!params?.id) return;

    const controller = new AbortController();
    dispatch({ type: 'LOAD_STARTED' });

    getClaim(params.id, controller.signal)
      .then(({ claim, version }) => dispatch({ type: 'LOAD_SUCCEEDED', claim, version }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return; // superseded — not a real error
        dispatch({
          type: 'LOAD_FAILED',
          error: e instanceof Error ? e.message : 'Failed to load claim',
        });
      });

    return () => controller.abort();
  }, [params?.id, session.epoch]);

  // Derived, not stored: the machine decides legality + authorization (it
  // rehydrates from the claim and answers `.can('APPROVE')`), plus "not already in
  // flight". An expired session gates EVERY transition (read from the session
  // layer, not owned here). While expired we also don't surface "approving": the
  // attempt was cut short by auth, the reload after re-auth resets the status.
  const isApproving = state.status === 'approving' && !session.expired;
  const canApprove =
    state.claim != null &&
    !isApproving &&
    !session.expired &&
    canFireOnMachine(state.claim, CURRENT_ACTOR, 'APPROVE');

  const handleApprove = () => {
    if (!params?.id || !canApprove || approveInFlight.current) return;
    approveInFlight.current = true;

    dispatch({ type: 'APPROVE_REQUESTED' });

    approveClaim(params.id)
      .then((updated) => dispatch({ type: 'APPROVE_SUCCEEDED', claim: updated }))
      .catch((e: unknown) => {
        // Split by what actually broke:
        //   401 → the ACTOR's session lapsed: hand it to the session layer
        //         (re-auth + reload), never into the claim's domain state.
        //   409 → the CLAIM changed: reconcile to the server's current state.
        //   else → the REQUEST failed: retryable error (#2).
        if (e instanceof SessionExpiredError) {
          session.expire();
        } else if (e instanceof ClaimConflictError) {
          dispatch({ type: 'APPROVE_CONFLICT', claim: e.current });
        } else {
          dispatch({
            type: 'APPROVE_FAILED',
            error: e instanceof Error ? e.message : 'Failed to approve claim',
          });
        }
      })
      .finally(() => {
        approveInFlight.current = false;
      });
  };

  // F5: amount is editable while under_review. Save sends the loaded base version
  // (If-Match) so a stale write is refused by the server, not silently applied.
  const isSaving = state.status === 'saving' && !session.expired;
  const canEdit = state.claim?.status === 'under_review' && !session.expired;

  const handleSave = () => {
    if (!params?.id || state.version == null || isSaving || session.expired) return;
    const amount = Number(state.draftAmount);
    if (Number.isNaN(amount)) return;

    dispatch({ type: 'SAVE_REQUESTED' });

    updateClaimAmount(params.id, amount, state.version)
      .then(({ claim, version }) => dispatch({ type: 'SAVE_SUCCEEDED', claim, version }))
      .catch((e: unknown) => {
        // Same split as approve: 401 → session layer; 409 → reconcile (here a
        // stale edit — adopt the server's current state + version); else retryable.
        if (e instanceof SessionExpiredError) {
          session.expire();
        } else if (e instanceof ClaimConflictError) {
          dispatch({
            type: 'SAVE_CONFLICT',
            claim: e.current,
            version: e.version ?? state.version ?? 1,
          });
        } else {
          dispatch({
            type: 'SAVE_FAILED',
            error: e instanceof Error ? e.message : 'Failed to save claim',
          });
        }
      });
  };

  return (
    <main style={{ maxWidth: 640, margin: '3rem auto', padding: '0 1rem' }}>
      <p style={{ marginBottom: '1.5rem' }}>
        <a href="/claims" style={{ color: '#0070f3', textDecoration: 'none' }}>
          ← all claims
        </a>
      </p>

      {state.status === 'loading' ? (
        <p style={{ color: '#666' }}>Loading claim details…</p>
      ) : state.status === 'error' ? (
        <div style={{ color: 'red', background: '#ffebeb', padding: '1rem', borderRadius: 4 }}>
          <h3>Load Error</h3>
          <p>{state.loadError}</p>
        </div>
      ) : state.claim ? (
        <ClaimDetailView
          claim={state.claim}
          actions={
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <button
                  onClick={handleApprove}
                  disabled={!canApprove}
                  style={{
                    padding: '0.6rem 1.2rem',
                    backgroundColor: canApprove ? '#0070f3' : '#ccc',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: canApprove ? 'pointer' : 'not-allowed',
                    fontWeight: 'bold',
                  }}
                >
                  Approve
                </button>

                <span style={{ color: '#666', fontSize: '0.9rem' }}>
                  Can Approve: <code style={{ fontWeight: 'bold' }}>{canApprove.toString()}</code>
                </span>
              </div>

              {isApproving ? (
                <p style={{ margin: 0, color: '#f39c12', fontWeight: '500' }}>
                  ⏳ Approving claim... (2s simulated delay)
                </p>
              ) : null}

              {state.approveError ? (
                <p style={{ margin: 0, color: 'red', fontWeight: 'bold' }}>
                  ❌ Error: {state.approveError}
                </p>
              ) : null}

              {/* F5: edit the amount. Save carries the loaded base version
                  (If-Match); a stale save is refused + reconciled, not clobbered. */}
              {canEdit ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <label htmlFor="amount" style={{ color: '#666', fontSize: '0.9rem' }}>
                    amount
                  </label>
                  <input
                    id="amount"
                    aria-label="amount"
                    type="number"
                    value={state.draftAmount}
                    onChange={(e) => dispatch({ type: 'EDIT_AMOUNT', value: e.target.value })}
                    disabled={isSaving}
                    style={{ padding: '0.4rem', width: 120 }}
                  />
                  <button
                    onClick={handleSave}
                    disabled={isSaving}
                    style={{ padding: '0.5rem 1rem' }}
                  >
                    Save
                  </button>
                  {isSaving ? <span style={{ color: '#f39c12' }}>💾 Saving…</span> : null}
                </div>
              ) : null}

              {state.saveError ? (
                <p style={{ margin: 0, color: '#b8860b', fontWeight: 500 }}>⚠️ {state.saveError}</p>
              ) : null}
            </div>
          }
        />
      ) : (
        <p>No claim data found.</p>
      )}
    </main>
  );
}
