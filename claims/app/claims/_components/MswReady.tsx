'use client';

import { useEffect, useState, type ReactNode } from 'react';

// Starts the MSW browser worker and only renders children once it is ready, so
// the very first claim fetch can't fire before interception is active. This
// keeps MSW-setup races OUT of the bug surface — the Phase A bugs we want live
// in the component state layer, not in the mock harness.
export function MswReady({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { worker } = await import('@/lib/mocks/browser');
      await worker.start({ onUnhandledRequest: 'bypass' });
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!ready) {
    return <p style={{ padding: '2rem', color: '#666' }}>Starting mock API…</p>;
  }
  return <>{children}</>;
}
