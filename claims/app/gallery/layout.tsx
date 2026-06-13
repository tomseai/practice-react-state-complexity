import type { ReactNode } from 'react';
import { MswReady } from '@/app/claims/_components/MswReady';

// Gallery showcases hit the same mock API, so they need the MSW worker too.
export default function GalleryLayout({ children }: { children: ReactNode }) {
  return <MswReady>{children}</MswReady>;
}
