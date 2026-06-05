import type { Claim } from '@/domain/claim.types';

// Thin fetch wrappers around the MSW-intercepted endpoints. Every call crosses a
// real client request boundary (the MSW boundary rule) so async chaos can be
// simulated later. These are the seams Phase A wires naive useState around.

async function asJson<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as T;
}

export function listClaims(): Promise<Claim[]> {
  return fetch('/api/claims').then((r) => asJson<Claim[]>(r));
}

export function getClaim(id: string): Promise<Claim> {
  return fetch(`/api/claims/${id}`).then((r) => asJson<Claim>(r));
}

/** Approve transition — resolves after the handler's 2s delay. */
export function approveClaim(id: string): Promise<Claim> {
  return fetch(`/api/claims/${id}/approve`, { method: 'POST' }).then((r) =>
    asJson<Claim>(r),
  );
}
