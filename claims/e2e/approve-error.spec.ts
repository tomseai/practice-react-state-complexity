import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase A — async bug #2: stuck loading flag on the error path.
//
// CLM-5500's approve fails server-side (500) after the 2s delay. When the
// request rejects, the UI must recover: show the error AND clear the in-flight
// state, so the button is usable again. The naive handler resets `isApproving`
// only on success, so on failure it stays `true` forever ("⏳ Approving…" never
// clears, button stuck disabled).
//
// RED against the naive code; GREEN once the reset lives in `finally`.
// ─────────────────────────────────────────────────────────────────────────
test('a failed approve surfaces the error and does not get stuck loading', async ({ page }) => {
  await page.goto('/claims/CLM-5500');

  const approve = page.getByRole('button', { name: 'Approve' });
  await expect(approve).toBeEnabled();

  await approve.click();

  // The error is shown…
  await expect(page.getByText(/Error:/)).toBeVisible();

  // …and the in-flight state is cleared: no lingering "Approving…", button usable.
  await expect(page.getByText(/Approving claim/)).toHaveCount(0);
  await expect(approve).toBeEnabled();
});
