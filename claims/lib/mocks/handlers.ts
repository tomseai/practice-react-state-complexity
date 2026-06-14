import { http, HttpResponse, delay } from 'msw';
import type { Claim } from '@/domain/claim.types';
import { canFire } from '@/domain/claim.transitions';
import { freshSeed } from '@/lib/mock-claims';

// In-memory store living in the browser worker. Seeded once; the approve
// handler mutates it so a later GET reflects the new status.
const store: Claim[] = freshSeed();

function findClaim(rawId: string | readonly string[] | undefined): Claim | undefined {
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  return store.find((c) => c.id === id);
}

// F5: optimistic-concurrency version per claim — a TRANSPORT concern (an ETag),
// NOT domain state. GET returns it as `ETag`; a write echoes the base version it
// saw in `If-Match`. Lazily 1 until the first write bumps it.
const versions = new Map<string, number>();
const versionOf = (id: string) => versions.get(id) ?? 1;

// Async-chaos fixture for bug #2: approving these claims always fails (500),
// after the usual 2s delay. Lets us exercise the error path deterministically.
const APPROVE_FAILS = new Set(['CLM-5500']);

// Async-chaos fixture for bug #3: loading these claims is slow (2s), so a newer
// selection can resolve first and an older one can clobber it afterwards.
const SLOW_LOAD = new Set(['CLM-9001']);

// Async-chaos fixture for F1: approving these claims conflicts — another reviewer
// changed the claim first. The approve returns 409 with the claim's CURRENT server
// state, and the store advances to it (so a refetch sees the new state too).
const APPROVE_CONFLICTS = new Set(['CLM-7700']);

// Async-chaos fixture for F3: the session expires mid-transition. Approving these
// claims returns 401 AFTER the usual 2s delay (the credential lapses while the
// request is in flight). Unlike 409 (the claim changed → reconcile) or 500 (a
// retryable server error), a 401 is about the ACTOR's authority, not the claim or
// the request — retrying as-is just 401s again, and there is nothing to reconcile.
const SESSION_EXPIRED = new Set(['CLM-4010']);

// Async-chaos fixture for F4: a lost response / timeout. The server APPLIES the
// approve, but the FIRST response never reaches the client (it times out), so the
// client retries. The naive approve has no idempotency key, so the retry is an
// independent POST that applies the transition a SECOND time.
const RETRY_LOST_RESPONSE = new Set(['CLM-3300']);

// How many times the approve transition was actually APPLIED server-side, per
// claim. Stands in for a real non-idempotent side effect (issue a payment, send
// an email, write an audit row). The F4 bug: a retried approve applies it twice.
const approveApplied = new Map<string, number>();
// Network attempts seen per claim — lets the fixture lose only the FIRST response.
const approveAttempts = new Map<string, number>();
// F4 fix: results already produced for an Idempotency-Key. A retry carrying a key
// we have seen returns the stored result WITHOUT re-applying the transition.
const approveByKey = new Map<string, Claim>();

// Build the `approved` variant from a claim. Phase D: we can't mutate fields onto
// an existing variant, so approving always produces a NEW variant. Approving
// implies verified evidence (#5) → documents become 'verified'.
function buildApproved(claim: Claim): Claim {
  return {
    id: claim.id,
    claimantId: claim.claimantId,
    claimantName: claim.claimantName,
    region: claim.region,
    amount: claim.amount,
    fraudCheck: claim.fraudCheck,
    payment: claim.payment,
    documents: 'verified',
    status: 'approved',
    approvedAt: '2026-06-04T12:00:00.000Z',
    approvedBy: 'reviewer-you',
    lastActivityAt: '2026-06-04T12:00:00.000Z',
  };
}

export const handlers = [
  http.get('/api/claims', () => HttpResponse.json(store)),

  // F4 test-only probe: how many times the approve transition was actually applied
  // server-side for this claim (the side-effect count). The e2e reads it to prove
  // a retried approve fires exactly once. (Specific path → matched before :id.)
  http.get('/api/claims/:id/_debug/approve-applied', ({ params }) => {
    const id = Array.isArray(params.id) ? params.id[0] : params.id;
    return HttpResponse.json({ applied: approveApplied.get(id as string) ?? 0 });
  }),

  http.get('/api/claims/:id', async ({ params }) => {
    const claim = findClaim(params.id);
    if (!claim) return new HttpResponse(null, { status: 404 });
    if (SLOW_LOAD.has(claim.id)) await delay(2000); // bug #3 fixture: slow load
    return HttpResponse.json(claim, { headers: { ETag: String(versionOf(claim.id)) } });
  }),

  // F5 — edit a claim field (here: amount). NAIVE (red): last-write-wins. The
  // client sends the base version it loaded (If-Match), but the handler IGNORES
  // it and overwrites unconditionally — so a stale save silently clobbers a newer
  // server value (a lost update). The fix must honour If-Match (optimistic
  // concurrency): refuse a stale write with 409 + the current state, so the
  // client reconciles instead of overwriting. The same check protects two-tab
  // writes (F6): a second tab's write carries a stale version and is refused.
  http.patch('/api/claims/:id', async ({ params, request }) => {
    const claim = findClaim(params.id);
    if (!claim) return new HttpResponse(null, { status: 404 });
    const body = (await request.json()) as { amount: number };
    const current = versionOf(claim.id);

    // Optimistic concurrency: the write must be based on the CURRENT version. A
    // stale If-Match means the server moved on (another actor / another tab) →
    // refuse with 409 + the current state + version. This doesn't forbid an
    // overwrite — it forbids a BLIND one: the client reconciles to the fresh
    // version and can re-save on it (a consented, version-safe overwrite).
    const ifMatch = request.headers.get('If-Match');
    if (ifMatch !== null && Number(ifMatch) !== current) {
      return HttpResponse.json(claim, { status: 409, headers: { ETag: String(current) } });
    }

    const updated = { ...claim, amount: body.amount } as Claim;
    store[store.indexOf(claim)] = updated;
    const next = current + 1;
    versions.set(claim.id, next);
    return HttpResponse.json(updated, { headers: { ETag: String(next) } });
  }),

  // Phase A async transition: approve takes 2 seconds. This slow boundary is
  // what provokes the first felt-pain bugs (double-click double-fire, stuck
  // isLoading, stale closure). The handler is deliberately permissive — no
  // legality/authorization guard yet (that arrives in Phase C/D).
  http.post('/api/claims/:id/approve', async ({ params, request }) => {
    await delay(2000);
    const claim = findClaim(params.id);
    if (!claim) return new HttpResponse(null, { status: 404 });

    // F4 fix — idempotency: if this exact logical operation already produced a
    // result (same Idempotency-Key), return it WITHOUT re-applying. This makes a
    // retried request safe: the server recognises the retry as the SAME operation
    // rather than treating it as a new approve (which would double-fire) or a
    // conflict (which would falsely look like F1).
    const idempotencyKey = request.headers.get('Idempotency-Key');
    if (idempotencyKey && approveByKey.has(idempotencyKey)) {
      return HttpResponse.json(approveByKey.get(idempotencyKey));
    }

    // Bug #2 fixture: a slow request that fails server-side.
    if (APPROVE_FAILS.has(claim.id)) {
      return new HttpResponse(null, { status: 500 });
    }

    // F3 fixture: the session expired while the 2s approve was in flight → 401.
    // The claim is untouched (no store write) — the credential lapsed, not the
    // record. So there is nothing to reconcile (the view is still current) and a
    // blind retry just 401s again until the actor re-authenticates.
    if (SESSION_EXPIRED.has(claim.id)) {
      return HttpResponse.json({ error: 'session_expired' }, { status: 401 });
    }

    // F4 fixture: the server applies the transition, but the FIRST response is
    // lost on the wire (a timeout). The client retries. NAIVE: each attempt is a
    // fresh POST with no idempotency key, so it re-applies the transition — the
    // retry double-fires it (approveApplied reaches 2 for a single user intent).
    if (RETRY_LOST_RESPONSE.has(claim.id)) {
      const attempt = (approveAttempts.get(claim.id) ?? 0) + 1;
      approveAttempts.set(claim.id, attempt);

      const approved = buildApproved(claim);
      store[store.indexOf(claim)] = approved;
      approveApplied.set(claim.id, (approveApplied.get(claim.id) ?? 0) + 1);
      // Record under the key BEFORE the response is lost, so the retry (same key)
      // is deduped above instead of re-applying.
      if (idempotencyKey) approveByKey.set(idempotencyKey, approved);

      if (attempt === 1) {
        return HttpResponse.error(); // server did the work; the response is lost
      }
      return HttpResponse.json(approved);
    }

    // F1 fixture: another reviewer changed the claim first → 409 Conflict, with
    // the claim's CURRENT server state in the body (here: bumped to needs_info, so
    // it is no longer approvable). The client decided APPROVE on a now-stale view;
    // the store advances so a refetch also sees the new truth.
    if (APPROVE_CONFLICTS.has(claim.id)) {
      const changed: Claim = {
        id: claim.id,
        claimantId: claim.claimantId,
        claimantName: claim.claimantName,
        region: claim.region,
        amount: claim.amount,
        documents: claim.documents,
        fraudCheck: claim.fraudCheck,
        payment: claim.payment,
        lastActivityAt: '2026-06-04T12:00:00.000Z',
        status: 'needs_info',
      };
      store[store.indexOf(claim)] = changed;
      return HttpResponse.json(changed, { status: 409 });
    }

    // Phase D: the union forbids mutating fields onto the existing variant, so
    // we build a NEW `approved` variant and swap it into the store.
    const approved = buildApproved(claim);
    store[store.indexOf(claim)] = approved;
    if (idempotencyKey) approveByKey.set(idempotencyKey, approved);
    return HttpResponse.json(approved);
  }),

  // F2 — the payment service fires MARK_PAID (a system webhook). The system clock
  // runs independently of the human clock, so this can arrive OUT OF ORDER —
  // before the claim is approved. NAIVE (red): it applies the payment regardless
  // of the current status, so an early webhook jumps a non-approved claim straight
  // to `paid` (skipping `approved`) — corruption. The fix must consult the §2
  // legality at this ingestion boundary, not just in the UI.
  http.post('/api/claims/:id/payment-webhook', async ({ params }) => {
    const claim = findClaim(params.id);
    if (!claim) return new HttpResponse(null, { status: 404 });

    // Route the system event through the §2 legality (the same table the UI's
    // machine is built from): MARK_PAID is legal only from `approved`. An
    // out-of-order webhook is refused HERE at the ingestion boundary, so it
    // cannot corrupt a non-approved claim. No raw store write that skips the rule.
    if (!canFire(claim.status, 'MARK_PAID')) {
      return HttpResponse.json(claim, { status: 409 }); // illegal now → no-op
    }

    const paid: Claim = {
      id: claim.id,
      claimantId: claim.claimantId,
      claimantName: claim.claimantName,
      region: claim.region,
      amount: claim.amount,
      documents: claim.documents,
      fraudCheck: claim.fraudCheck,
      status: 'paid',
      payment: 'paid',
      paidAt: '2026-06-05T12:00:00.000Z',
      lastActivityAt: '2026-06-05T12:00:00.000Z',
    };
    store[store.indexOf(claim)] = paid;
    return HttpResponse.json(paid);
  }),
];
