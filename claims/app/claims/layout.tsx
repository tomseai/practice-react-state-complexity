import type { ReactNode } from 'react';
import { MswReady } from './_components/MswReady';
import { SessionProvider } from '@/lib/session';

// Scopes the MSW worker to the /claims subtree. Everything under here fetches
// through the mock API. SessionProvider adds the app-level auth boundary (F3): a
// 401 from any request trips a global re-auth prompt — session is cross-cutting,
// not a per-page concern.
export default function ClaimsLayout({ children }: { children: ReactNode }) {
  return (
    <MswReady>
      <SessionProvider>{children}</SessionProvider>
    </MswReady>
  );
}
