import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase A — async bug #1: double-click double-fire.
//
// The approve transition is slow (2s MSW delay) and the Approve button is not
// disabled while the request is in flight, so clicking twice fires the
// transition twice. This test asserts the transition must fire EXACTLY ONCE,
// no matter how many times the button is clicked.
//
// It is expected to FAIL against the naive implementation (it documents the
// bug). Do not weaken the assertion to make it green — fix the component so
// the second click cannot fire a second request.
// ─────────────────────────────────────────────────────────────────────────
test('double-clicking the slow Approve button fires the transition only once', async ({ page }) => {
  const approveCalls: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/approve')) {
      approveCalls.push(req.url());
    }
  });

  await page.goto('/claims/CLM-1001');

  const approve = page.getByRole('button', { name: 'Approve' });
  await expect(approve).toBeEnabled();

  // Two fast clicks, both well within the 2s window.
  await approve.click();
  await approve.click();

  // Wait for the transition to resolve (status flips to approved).
  await expect(page.locator('dd code').first()).toHaveText('approved');

  expect(approveCalls).toHaveLength(1);
});
