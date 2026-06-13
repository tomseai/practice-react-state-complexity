'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getClaim, approveClaim } from '@/lib/api';
import { ClaimDetailView } from '../_components/ClaimDetailView';
import type { Claim } from '@/domain/claim.types';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE A EXERCISE — your seam. Wire this with NAIVE useState.              ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║                                                                            ║
// ║  Goal: load the claim and implement the APPROVE transition using a         ║
// ║  separate `useState` per concern (intentionally naive — no reducer, no     ║
// ║  machine yet). The 2s delay in the MSW approve handler is what makes the   ║
// ║  bugs show up.                                                             ║
// ║                                                                            ║
// ║  The harness is ready for you:                                            ║
// ║    import { getClaim, approveClaim } from '@/lib/api';                      ║
// ║    import { ClaimDetailView } from '../_components/ClaimDetailView';        ║
// ║    import type { Claim } from '@/domain/claim.types';                       ║
// ║                                                                            ║
// ║  Candidate concerns to split into separate useState (your call which):     ║
// ║    • the loaded claim record (Claim | null)                                ║
// ║    • a load error                                                          ║
// ║    • isApproving / loading flag for the approve request                    ║
// ║    • an approve error                                                      ║
// ║    • an optimistic local status?  a derived `canApprove`?                  ║
// ║                                                                            ║
// ║  Build the Approve button + status text yourself and pass it to            ║
// ║  <ClaimDetailView claim={claim} actions={…} />.                            ║
// ║                                                                            ║
// ║  Don't pre-solve the bugs — the point is to FEEL them first:               ║
// ║    – double-click the slow Approve → does it double-fire?                  ║
// ║    – navigate away mid-request → stale setState on an unmounted view?      ║
// ║    – does isApproving ever get stuck on after an error?                    ║
// ║    – does any derived value drift out of sync with the real status?        ║
// ║                                                                            ║
// ║  Replace everything below this banner with your implementation.            ║
// ╚══════════════════════════════════════════════════════════════════════════╝

export default function ClaimDetailPage() {
  const params = useParams<{ id: string }>();

  const [claim, setClaim] = useState<Claim | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [canApprove, setCanApprove] = useState<boolean>(false);

  // 1. Load the claim
  useEffect(() => {
    if (!params?.id) return;

    setIsLoading(true);
    setLoadError(null);

    getClaim(params.id)
      .then((data) => {
        setClaim(data);
        // Naive: syncing canApprove synchronously from data
        setCanApprove(data.status === 'under_review');
        setIsLoading(false);
      })
      .catch((e: unknown) => {
        setLoadError(e instanceof Error ? e.message : 'Failed to load claim');
        setIsLoading(false);
      });

    // Intentionally omitting cleanup/active flags to trigger unmounted view bugs when navigating away mid-request
  }, [params?.id]);

  // 2. Handle approval
  const handleApprove = () => {
    if (!params?.id) return;

    console.log('Approving claim', params.id);
    setIsApproving(true);
    setApproveError(null);

    approveClaim(params.id)
      .then((updatedClaim) => {
        setClaim(updatedClaim);
        setIsApproving(false);
        // Intentionally buggy state-drift: forget to update canApprove state here!
        // This will result in canApprove staying `true` even though the claim status is now `approved`.
      })
      .catch((e: unknown) => {
        const errorMsg = e instanceof Error ? e.message : 'Failed to approve claim';
        setApproveError(errorMsg);
        // Intentionally buggy: forget to reset isApproving to false on error, so loading flag gets permanently stuck.
      });
  };

  return (
    <main style={{ maxWidth: 640, margin: '3rem auto', padding: '0 1rem' }}>
      <p style={{ marginBottom: '1.5rem' }}>
        <a href="/claims" style={{ color: '#0070f3', textDecoration: 'none' }}>
          ← all claims
        </a>
      </p>

      {isLoading ? (
        <p style={{ color: '#666' }}>Loading claim details…</p>
      ) : loadError ? (
        <div style={{ color: 'red', background: '#ffebeb', padding: '1rem', borderRadius: 4 }}>
          <h3>Load Error</h3>
          <p>{loadError}</p>
        </div>
      ) : claim ? (
        <>
          <ClaimDetailView
            claim={claim}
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
                    Can Approve State: <code style={{ fontWeight: 'bold' }}>{canApprove.toString()}</code>
                  </span>
                </div>

                {isApproving ? (
                  <p style={{ margin: 0, color: '#f39c12', fontWeight: '500' }}>
                    ⏳ Approving claim... (2s simulated delay)
                  </p>
                ) : null}

                {approveError ? (
                  <p style={{ margin: 0, color: 'red', fontWeight: 'bold' }}>
                    ❌ Error: {approveError}
                  </p>
                ) : null}
              </div>
            }
          />
        </>
      ) : (
        <p>No claim data found.</p>
      )}
    </main>
  );
}
