import type { ReactNode } from 'react';
import { type Claim, assertNever } from '@/domain/claim.types';

// Pure, read-only presentation of a claim. It holds NO state and makes no
// transition decisions — the detail page owns all of that and passes the action
// UI in through `actions`.
export function ClaimDetailView({
  claim,
  actions,
}: {
  claim: Claim;
  actions?: ReactNode;
}) {
  return (
    <article style={{ display: 'grid', gap: '0.75rem' }}>
      <header>
        <h1 style={{ margin: 0 }}>{claim.id}</h1>
        <p style={{ margin: '0.25rem 0', color: '#555' }}>
          {claim.claimantName} · {claim.region} · {formatAmount(claim.amount)}
        </p>
      </header>

      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.25rem 1rem', margin: 0 }}>
        {/* Always-present (ClaimBase). status first — the drift e2e reads it. */}
        <Field label="status" value={claim.status} strong />
        <Field label="documents" value={claim.documents} />
        <Field label="fraud check" value={claim.fraudCheck} />
        <Field label="payment" value={claim.payment} />

        {/* Variant-specific companion data, type-safe after narrowing. */}
        {companionFields(claim).map((f) => (
          <Field key={f.label} label={f.label} value={f.value} />
        ))}

        <Field label="last activity" value={claim.lastActivityAt} />
      </dl>

      {actions ? <div style={{ marginTop: '0.5rem' }}>{actions}</div> : null}
    </article>
  );
}

// Exhaustive over the 10 variants: each case can only read the companion fields
// that exist on that variant, and `assertNever` makes a forgotten case a compile
// error. Snapshot model — only the current state's data is shown.
function companionFields(claim: Claim): { label: string; value: string }[] {
  switch (claim.status) {
    case 'draft':
    case 'triage':
    case 'needs_info':
      return [];
    case 'submitted':
      return [{ label: 'submitted at', value: claim.submittedAt }];
    case 'under_review':
      return [{ label: 'reviewer', value: claim.reviewerId }];
    case 'approved':
      return [
        { label: 'approved at', value: claim.approvedAt },
        { label: 'approved by', value: claim.approvedBy },
      ];
    case 'paid':
      return [{ label: 'paid at', value: claim.paidAt }];
    case 'rejected':
      return [
        { label: 'rejected at', value: claim.rejectedAt },
        { label: 'rejection reason', value: claim.rejectionReason },
      ];
    case 'closed':
      return [
        { label: 'closed at', value: claim.closedAt },
        { label: 'close reason', value: claim.closeReason },
      ];
    case 'reopened':
      return [
        { label: 'reopened at', value: claim.reopenedAt },
        { label: 'reopen reason', value: claim.reopenReason },
      ];
    default:
      return assertNever(claim);
  }
}

function Field({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt style={{ color: '#888' }}>{label}</dt>
      <dd style={{ margin: 0, fontWeight: strong ? 600 : 400 }}>
        <code>{value}</code>
      </dd>
    </>
  );
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR' }).format(amount);
}
