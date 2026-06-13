import { http, HttpResponse, delay } from 'msw';
import type { Claim } from '@/domain/claim.types';
import { freshSeed } from '@/lib/mock-claims';

// In-memory store living in the browser worker. Seeded once; the approve
// handler mutates it so a later GET reflects the new status.
const store: Claim[] = freshSeed();

function findClaim(rawId: string | readonly string[] | undefined): Claim | undefined {
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  return store.find((c) => c.id === id);
}

// Async-chaos fixture for bug #2: approving these claims always fails (500),
// after the usual 2s delay. Lets us exercise the error path deterministically.
const APPROVE_FAILS = new Set(['CLM-5500']);

export const handlers = [
  http.get('/api/claims', () => HttpResponse.json(store)),

  http.get('/api/claims/:id', ({ params }) => {
    const claim = findClaim(params.id);
    if (!claim) return new HttpResponse(null, { status: 404 });
    return HttpResponse.json(claim);
  }),

  // Phase A async transition: approve takes 2 seconds. This slow boundary is
  // what provokes the first felt-pain bugs (double-click double-fire, stuck
  // isLoading, stale closure). The handler is deliberately permissive — no
  // legality/authorization guard yet (that arrives in Phase C/D).
  http.post('/api/claims/:id/approve', async ({ params }) => {
    await delay(2000);
    const claim = findClaim(params.id);
    if (!claim) return new HttpResponse(null, { status: 404 });

    // Bug #2 fixture: a slow request that fails server-side.
    if (APPROVE_FAILS.has(claim.id)) {
      return new HttpResponse(null, { status: 500 });
    }

    claim.status = 'approved';
    claim.approvedAt = '2026-06-04T12:00:00.000Z';
    claim.approvedBy = 'reviewer-you';
    claim.lastActivityAt = '2026-06-04T12:00:00.000Z';
    return HttpResponse.json(claim);
  }),
];
