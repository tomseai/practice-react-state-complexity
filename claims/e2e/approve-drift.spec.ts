import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase A — async bug #4: derived-state drift.
//
// `canApprove` must always reflect the live status. After a successful approve
// the status is no longer `under_review`, so the Approve button must be
// disabled — an approved claim cannot be re-approved. A stored, manually synced
// canApprove drifts (stays `true`); a value computed from claim.status cannot.
// ─────────────────────────────────────────────────────────────────────────
test('an approved claim can no longer be approved (no derived drift)', async ({ page }) => {
  await page.goto('/claims/CLM-1001');

  const approve = page.getByRole('button', { name: 'Approve' });
  await expect(approve).toBeEnabled();

  await approve.click();

  // Transition resolves → status flips to approved.
  await expect(page.locator('dd code').first()).toHaveText('approved');

  // Derived rule: an approved claim is not approvable. With drift this stays enabled.
  await expect(approve).toBeDisabled();
});
