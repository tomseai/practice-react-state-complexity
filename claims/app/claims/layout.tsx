import type { ReactNode } from 'react';
import { MswReady } from './_components/MswReady';

// Scopes the MSW worker to the /claims subtree. Everything under here fetches
// through the mock API.
export default function ClaimsLayout({ children }: { children: ReactNode }) {
  return <MswReady>{children}</MswReady>;
}
