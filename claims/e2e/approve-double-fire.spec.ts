import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase A — async bug #1: double-click double-fire.
//
// The approve transition is slow (2s MSW delay). A rapid double-click must fire
// the transition EXACTLY ONCE. The double-click is dispatched as two clicks in a
// single task (worst case): this beats React's re-render, so a `disabled`
// attribute or an `isApproving` state check cannot stop it — only a synchronous
// in-flight guard (a ref) can. Keeping the click synchronous also isolates this
// from bug #4 (drift), which would otherwise re-enable the button and let a
// patient second click fire a late request.
//
// RED against the naive code (and against a disable-only fix); GREEN once the
// action is guarded synchronously. Do not weaken the assertion to make it pass.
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

  // Two clicks in one task, before React can re-render and disable the button.
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Approve',
    );
    btn?.click();
    btn?.click();
  });

  // The button locks while in flight, and the transition resolves once.
  await expect(approve).toBeDisabled();
  await expect(page.locator('dd code').first()).toHaveText('approved');

  expect(approveCalls).toHaveLength(1);
});
