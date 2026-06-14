import { test, expect, type Page } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase F / F4 — retry / idempotency (a lost response, not a lost request).
//
// CLM-3300 is approvable. The approve POST APPLIES on the server, but its FIRST
// response never reaches the client (a timeout). The client retries (api.ts
// retries once on a network error). The retry succeeds and the UI shows
// `approved` — so to the user it looks perfectly fine.
//
// But the transition was applied TWICE server-side: the lost first attempt and
// the retry. With a real non-idempotent side effect (issue a payment, send an
// email, write an audit row) that is a duplicate. The fix is an idempotency key
// so the server recognises the retry as the SAME logical operation and applies
// it exactly once.
//
// RED until F4 is fixed: the keyless retry double-fires (applied === 2).
//
// NOTE: observe within ONE page load (no reload — a reload re-seeds the in-memory
// MSW store and resets the counter).
// ─────────────────────────────────────────────────────────────────────────

const appliedCount = (page: Page, id: string) =>
  page.evaluate(
    (claimId) =>
      fetch(`/api/claims/${claimId}/_debug/approve-applied`)
        .then((r) => r.json())
        .then((d) => d.applied as number),
    id,
  );

test('a retried approve (lost first response) must fire the transition exactly once', async ({
  page,
}) => {
  await page.goto('/claims/CLM-3300');

  const approve = page.getByRole('button', { name: 'Approve' });
  await expect(approve).toBeEnabled();

  await approve.click();

  // The retry eventually lands → the UI shows approved (looks fine to the user)…
  await expect(page.locator('dd code').first()).toHaveText('approved');

  // …but the transition must have been APPLIED exactly once on the server.
  expect(await appliedCount(page, 'CLM-3300')).toBe(1);
});
