import { test, expect, type Page } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase F / F2 — out-of-order system event (payment webhook before approval).
//
// The payment service fires MARK_PAID on its own clock. It can arrive BEFORE the
// claim is approved. MARK_PAID is legal only from `approved` (§2), so an early
// webhook must be rejected at the ingestion boundary — not blindly applied.
//
// RED until F2 is fixed: the naive webhook handler applies the payment regardless
// of status, so an early webhook jumps an `under_review` claim straight to `paid`.
//
// NOTE: we observe within ONE page load (fire + GET via page.evaluate). A full
// page.reload() would re-seed the in-memory MSW store and wipe the effect, so it
// can't be used to check what the webhook actually did.
// ─────────────────────────────────────────────────────────────────────────

// fire the webhook the way the payment service would — a POST MSW intercepts
const fireWebhook = (page: Page, id: string) =>
  page.evaluate(
    (claimId) =>
      fetch(`/api/claims/${claimId}/payment-webhook`, { method: 'POST' }).then((r) => r.status),
    id,
  );

// read the claim's current server status from the SAME store (no reload)
const serverStatus = (page: Page, id: string) =>
  page.evaluate(
    (claimId) => fetch(`/api/claims/${claimId}`).then((r) => r.json()).then((c) => c.status),
    id,
  );

test('an early MARK_PAID webhook must NOT jump a non-approved claim to paid', async ({ page }) => {
  await page.goto('/claims/CLM-1001'); // under_review
  // wait for the detail to render → confirms MSW is active before raw fetches
  await expect(page.locator('dd code').first()).toHaveText('under_review');

  await fireWebhook(page, 'CLM-1001'); // payment service fires too early
  // illegal from under_review (§2: MARK_PAID only from approved) → claim unchanged
  expect(await serverStatus(page, 'CLM-1001')).toBe('under_review');
});

test('a MARK_PAID webhook on an approved claim is legal and marks it paid', async ({ page }) => {
  await page.goto('/claims/CLM-1006'); // approved
  await expect(page.locator('dd code').first()).toHaveText('approved');

  await fireWebhook(page, 'CLM-1006');
  expect(await serverStatus(page, 'CLM-1006')).toBe('paid');
});
