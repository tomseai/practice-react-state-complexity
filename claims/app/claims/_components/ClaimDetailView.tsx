import type { ReactNode } from 'react';
import type { Claim } from '@/domain/claim.types';

// Pure, read-only presentation of a claim. It holds NO state and makes no
// transition decisions — the detail page owns all of that and passes the action
// UI in through `actions`. This keeps the Phase A exercise focused on state, not
// markup.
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
        <Field label="status" value={claim.status} strong />
        <Field label="documents" value={claim.documents} />
        <Field label="fraud check" value={claim.fraudCheck} />
        <Field label="payment" value={claim.payment} />
        {claim.approvedAt ? <Field label="approved at" value={claim.approvedAt} /> : null}
        {claim.approvedBy ? <Field label="approved by" value={claim.approvedBy} /> : null}
        <Field label="last activity" value={claim.lastActivityAt} />
      </dl>

      {actions ? <div style={{ marginTop: '0.5rem' }}>{actions}</div> : null}
    </article>
  );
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
