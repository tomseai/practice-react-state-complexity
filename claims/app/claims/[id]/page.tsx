'use client';

import { useParams } from 'next/navigation';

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

  return (
    <main style={{ maxWidth: 640, margin: '3rem auto', padding: '0 1rem' }}>
      <p>
        <a href="/claims">← all claims</a>
      </p>
      <h1>
        Claim <code>{params.id}</code>
      </h1>
      <p style={{ color: '#a60', background: '#fffbe6', padding: '0.75rem 1rem', borderRadius: 6 }}>
        Phase A exercise stub. Implement the claim load + naive-useState approve transition here
        (see the banner comment in this file).
      </p>
    </main>
  );
}
