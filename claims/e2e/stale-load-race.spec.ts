import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase A — async bug #3: a stale async result clobbers a newer one (load race).
//
// The /gallery/stale-load-race panel stays mounted and changes only `selectedId`
// in state, so a slow earlier load can resolve AFTER a newer one and overwrite
// it. Select the slow claim, then immediately the fast one: the fast result
// shows, then ~2s later the stale slow result must NOT replace it.
//
// RED against the naive effect (no cleanup); GREEN once a stale result is
// ignored (active flag in cleanup, or AbortController).
// ─────────────────────────────────────────────────────────────────────────
test('a stale slow load must not overwrite a newer selection', async ({ page }) => {
  await page.goto('/gallery/stale-load-race');

  await page.getByRole('button', { name: /CLM-9001 \(slow\)/ }).click();
  await page.getByRole('button', { name: /CLM-1001 \(fast\)/ }).click();

  // The fast selection resolves first and is shown.
  await expect(page.getByTestId('loaded')).toHaveText('CLM-1001');

  // Wait out the stale slow load — it must NOT clobber the newer selection.
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('loaded')).toHaveText('CLM-1001');
});
