'use client';

import { useEffect, useState } from 'react';
import { getClaim } from '@/lib/api';
import type { Claim } from '@/domain/claim.types';

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PHASE A — bug #3 showcase: stale async result (load race).               ║
// ╠══════════════════════════════════════════════════════════════════════════╣
// ║  Unlike the /claims/[id] page (which Next REMOUNTS on a param change, so   ║
// ║  the stale result lands on a dead instance and is silently ignored), this  ║
// ║  panel stays mounted and only changes `selectedId` in state. So a slow     ║
// ║  earlier request CAN resolve after a newer one and clobber it — visibly.   ║
// ║                                                                            ║
// ║  Repro: click "slow" then immediately "fast". The fast claim shows, then   ║
// ║  ~2s later the stale slow response overwrites it — "Loaded" no longer      ║
// ║  matches "Selected".                                                       ║
// ║                                                                            ║
// ║  FIX (#3): the load effect aborts the in-flight request on the next select ║
// ║  (or unmount) via an AbortController, so a stale result never lands. An     ║
// ║  `active` flag in the cleanup is the lighter alternative (ignores, not      ║
// ║  cancels).                                                                 ║
// ╚══════════════════════════════════════════════════════════════════════════╝

const SLOW = 'CLM-9001'; // 2s GET (SLOW_LOAD in lib/mocks/handlers.ts)
const FAST = 'CLM-1001'; // instant GET

export default function StaleLoadRacePage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Claim | null>(null);

  useEffect(() => {
    if (!selectedId) return;
    // Fix #3: abort the in-flight request when selectedId changes (or on unmount).
    // The superseded request rejects with an AbortError (swallowed below), so a
    // stale result can never call setLoaded.
    const controller = new AbortController();
    getClaim(selectedId, controller.signal)
      .then(({ claim }) => setLoaded(claim))
      .catch(() => {});
    return () => controller.abort();
  }, [selectedId]);

  return (
    <main style={{ maxWidth: 640, margin: '3rem auto', padding: '0 1rem', lineHeight: 1.6 }}>
      <h1>Stale load race</h1>
      <p style={{ color: '#555' }}>
        Click <b>slow</b>, then immediately <b>fast</b>. The fast claim shows, then ~2s later the
        stale slow response clobbers it — “Loaded” stops matching “Selected”.
      </p>

      <div style={{ display: 'flex', gap: '0.75rem', margin: '1rem 0' }}>
        <button onClick={() => setSelectedId(SLOW)}>Load {SLOW} (slow)</button>
        <button onClick={() => setSelectedId(FAST)}>Load {FAST} (fast)</button>
      </div>

      <p>
        Selected: <code data-testid="selected">{selectedId ?? '—'}</code>
      </p>
      <p>
        Loaded: <code data-testid="loaded">{loaded?.id ?? '—'}</code>{' '}
        {loaded ? <span style={{ color: '#888' }}>({loaded.claimantName})</span> : null}
      </p>
    </main>
  );
}
