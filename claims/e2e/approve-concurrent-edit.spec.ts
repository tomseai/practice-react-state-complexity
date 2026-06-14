import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase F / F1 — concurrent edit (optimism vs authority).
//
// CLM-7700 looks approvable locally (under_review, cleared, in-region), so the
// Approve button is enabled. But the approve POST returns 409: another reviewer
// already changed the claim (server moved it to needs_info). The client decided
// APPROVE on a now-stale view.
//
// Desired: the UI RECONCILES to the server's current truth (needs_info) instead
// of staying on the stale under_review with a dead generic error. RED until F1
// is fixed (today the 409 body is discarded and the view stays under_review).
// ─────────────────────────────────────────────────────────────────────────
test('a conflicting approve reconciles to the server state, not a stale view', async ({ page }) => {
  await page.goto('/claims/CLM-7700');

  const approve = page.getByRole('button', { name: 'Approve' });
  await expect(approve).toBeEnabled();

  await approve.click();

  // Another reviewer won the race → the claim is now needs_info on the server.
  // The view must reflect that current state.
  await expect(page.locator('dd code').first()).toHaveText('needs_info');

  // …and a re-approve must be impossible on the reconciled (non-approvable) state.
  await expect(approve).toBeDisabled();
});
