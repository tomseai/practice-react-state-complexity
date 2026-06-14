'use client';

import { useEffect, useReducer, useRef } from 'react';
import { useParams } from 'next/navigation';
import { getClaim, approveClaim, ClaimConflictError } from '@/lib/api';
import { canFireOnMachine } from '@/domain/claim.machine.decide';
import { CURRENT_ACTOR } from '@/lib/current-actor';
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

  // Synchronous double-fire guard — still needed: a same-task double-click beats
  // any render-driven state, so it beats a dispatched event too.
  const approveInFlight = useRef(false);

  // Load the claim. Aborts on id change / unmount so a stale result can't land (#3).
  useEffect(() => {
    if (!params?.id) return;

    const controller = new AbortController();
    dispatch({ type: 'LOAD_STARTED' });

    getClaim(params.id, controller.signal)
      .then((data) => dispatch({ type: 'LOAD_SUCCEEDED', claim: data }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return; // superseded — not a real error
        dispatch({
          type: 'LOAD_FAILED',
          error: e instanceof Error ? e.message : 'Failed to load claim',
        });
      });

    return () => controller.abort();
  }, [params?.id]);

  // Derived, not stored: the machine decides legality + authorization (it
  // rehydrates from the claim and answers `.can('APPROVE')`), plus "not already in
  // flight". The single source of truth is the loaded claim + the reducer status;
  // the machine is a pure decision function over them.
  const isApproving = state.status === 'approving';
  const canApprove =
    state.claim != null && !isApproving && canFireOnMachine(state.claim, CURRENT_ACTOR, 'APPROVE');

  const handleApprove = () => {
    if (!params?.id || !canApprove || approveInFlight.current) return;
    approveInFlight.current = true;

    dispatch({ type: 'APPROVE_REQUESTED' });

    approveClaim(params.id)
      .then((updated) => dispatch({ type: 'APPROVE_SUCCEEDED', claim: updated }))
      .catch((e: unknown) => {
        // Split by error type: a 409 conflict is NOT a retryable failure — it
        // carries the server's current claim, so we RECONCILE to it (optimism
        // vs authority). Everything else stays the retryable error path (#2).
        if (e instanceof ClaimConflictError) {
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
            </div>
          }
        />
      ) : (
        <p>No claim data found.</p>
      )}
    </main>
  );
}
