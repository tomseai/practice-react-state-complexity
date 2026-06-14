import type { Claim } from '@/domain/claim.types';

// Thin fetch wrappers around the MSW-intercepted endpoints. Every call crosses a
// real client request boundary (the MSW boundary rule) so async chaos can be
// simulated later. These are the seams Phase A wires naive useState around.

async function asJson<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as T;
}

// A 409 on approve = concurrent edit: another reviewer changed the claim first.
// Unlike a 500 (retry might help), this needs the CURRENT server state so the
// client can reconcile — so we carry that state on the error instead of throwing
// it away. (optimism vs authority — the server is the authority.)
export class ClaimConflictError extends Error {
  constructor(readonly current: Claim) {
    super('Claim was changed by another reviewer');
    this.name = 'ClaimConflictError';
  }
}

export function listClaims(): Promise<Claim[]> {
  return fetch('/api/claims').then((r) => asJson<Claim[]>(r));
}

export function getClaim(id: string, signal?: AbortSignal): Promise<Claim> {
  // `signal ? … : undefined` (not `{ signal }`) so we never pass an explicit
  // `undefined` — exactOptionalPropertyTypes rejects that on RequestInit.signal.
  return fetch(`/api/claims/${id}`, signal ? { signal } : undefined).then((r) =>
    asJson<Claim>(r),
  );
}

/** Approve transition — resolves after the handler's 2s delay. A 409 means a
 *  concurrent edit: reject with ClaimConflictError carrying the current state. */
export function approveClaim(id: string): Promise<Claim> {
  return fetch(`/api/claims/${id}/approve`, { method: 'POST' }).then(async (r) => {
    if (r.status === 409) {
      throw new ClaimConflictError((await r.json()) as Claim);
    }
    return asJson<Claim>(r);
  });
}
