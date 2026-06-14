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

// A 401 on a transition = the session expired mid-flight. Categorically different
// from a 409 (the claim changed → reconcile) or a 500 (retryable): it's about the
// ACTOR's authority, not the record or the request. The caller routes it to the
// SESSION layer (re-auth + reload), never into the claim's domain state.
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has expired');
    this.name = 'SessionExpiredError';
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

/** One approve POST. A 401 → session expired; a 409 → concurrent edit (carries
 *  the server's current state). A network failure rejects with a TypeError. The
 *  idempotency key identifies the LOGICAL operation so a retry is deduped. */
function postApprove(id: string, idempotencyKey: string): Promise<Claim> {
  return fetch(`/api/claims/${id}/approve`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
  }).then(async (r) => {
    if (r.status === 401) {
      throw new SessionExpiredError();
    }
    if (r.status === 409) {
      throw new ClaimConflictError((await r.json()) as Claim);
    }
    return asJson<Claim>(r);
  });
}

/** Approve transition — resolves after the handler's 2s delay.
 *
 *  F4: a lost response / timeout is retried once. The retry is SAFE because both
 *  attempts carry the SAME idempotency key (generated ONCE here, outside the retry
 *  — a per-attempt key would defeat the point): if the first attempt already
 *  reached the server, the server returns the stored result instead of applying
 *  the transition again. Only a network failure (TypeError) is retried — a
 *  401/409/500 is a real answer, not a lost one. */
export async function approveClaim(id: string): Promise<Claim> {
  const idempotencyKey = crypto.randomUUID();
  try {
    return await postApprove(id, idempotencyKey);
  } catch (e) {
    if (e instanceof TypeError) {
      return await postApprove(id, idempotencyKey); // network error → retry once
    }
    throw e;
  }
}
