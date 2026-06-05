'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Claim } from '@/domain/claim.types';
import { listClaims } from '@/lib/api';

// Reference harness, not the Phase A exercise. A plain client-side fetch into
// naive useState so you can navigate to a claim. The interesting state work
// (the approve transition) lives on the detail page.
export default function ClaimsListPage() {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listClaims()
      .then((data) => {
        if (active) setClaims(data);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load claims');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main style={{ maxWidth: 760, margin: '3rem auto', padding: '0 1rem' }}>
      <h1>Claims</h1>
      {error ? <p style={{ color: 'crimson' }}>{error}</p> : null}
      {!claims && !error ? <p style={{ color: '#666' }}>Loading…</p> : null}
      {claims ? (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #ddd' }}>
              <th style={{ padding: '0.5rem 0.5rem 0.5rem 0' }}>Claim</th>
              <th>Claimant</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((c) => (
              <tr key={c.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                <td style={{ padding: '0.5rem 0.5rem 0.5rem 0' }}>
                  <Link href={`/claims/${c.id}`}>{c.id}</Link>
                </td>
                <td>{c.claimantName}</td>
                <td>
                  <code>{c.status}</code>
                </td>
                <td style={{ textAlign: 'right' }}>{c.amount.toLocaleString('en-US')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </main>
  );
}
