import { test, expect, type Page } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase F / F5 — offline divergence (stale edit vs a newer server version).
//
// The reviewer loads CLM-2200 (amount 5000, version 1) and edits the amount
// locally. Meanwhile another actor changes the amount on the server (→ 8888,
// version 2). When the reviewer saves, their write is based on the STALE version
// 1. Optimistic concurrency must refuse it (409) and reconcile to the server's
// current value — NOT silently overwrite the newer one (a lost update).
//
// The same version check protects two-tab writes (F6): a second tab saving on a
// stale version is refused for the same reason.
//
// RED until F5 is fixed: the naive PATCH is last-write-wins (ignores If-Match),
// so the stale save clobbers the concurrent 8888 with 7000.
//
// NOTE: observe within ONE page load (no reload — a reload re-seeds the in-memory
// MSW store and resets the version).
// ─────────────────────────────────────────────────────────────────────────

const serverAmount = (page: Page, id: string) =>
  page.evaluate(
    (claimId) =>
      fetch(`/api/claims/${claimId}`)
        .then((r) => r.json())
        .then((c) => c.amount as number),
    id,
  );

// another actor edits the server meanwhile, based on the same version 1
const concurrentEdit = (page: Page, id: string, amount: number) =>
  page.evaluate(
    ({ claimId, value }) =>
      fetch(`/api/claims/${claimId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'If-Match': '1' },
        body: JSON.stringify({ amount: value }),
      }).then((r) => r.status),
    { claimId: id, value: amount },
  );

test('a stale edit must reconcile to the newer server value, not clobber it', async ({ page }) => {
  await page.goto('/claims/CLM-2200');
  await expect(page.locator('dd code').first()).toHaveText('under_review');

  // the reviewer edits locally (based on the loaded version 1)
  await page.getByLabel('amount').fill('7000');

  // another actor changes the server first → amount 8888, version 2
  expect(await concurrentEdit(page, 'CLM-2200', 8888)).toBe(200);

  // the reviewer saves on the now-stale version 1 — wait for that PATCH to settle
  const saveDone = page.waitForResponse(
    (r) => r.url().endsWith('/api/claims/CLM-2200') && r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Save' }).click();
  await saveDone;

  // the newer server value must survive — the stale save is refused, not applied
  expect(await serverAmount(page, 'CLM-2200')).toBe(8888);
});

// The version check forbids a BLIND overwrite, not overwriting itself: after the
// conflict is surfaced and reconciled (the client re-bases on the fresh version),
// a second save is a CONSENTED, version-safe overwrite — it succeeds.
test('after the conflict, a re-based save knowingly overwrites the server value', async ({
  page,
}) => {
  await page.goto('/claims/CLM-2200');
  await expect(page.locator('dd code').first()).toHaveText('under_review');
  await page.getByLabel('amount').fill('7000');
  expect(await concurrentEdit(page, 'CLM-2200', 8888)).toBe(200);

  const save = page.getByRole('button', { name: 'Save' });
  const patch = () =>
    page.waitForResponse(
      (r) => r.url().endsWith('/api/claims/CLM-2200') && r.request().method() === 'PATCH',
    );

  // first save → 409 → reconcile (server stays 8888, draft kept at 7000)
  let done = patch();
  await save.click();
  await done;
  expect(await serverAmount(page, 'CLM-2200')).toBe(8888);

  // the reviewer sees the conflict and chooses to overwrite — save again, now on
  // the fresh version → succeeds (a consented overwrite, not a lost update)
  done = patch();
  await save.click();
  await done;
  expect(await serverAmount(page, 'CLM-2200')).toBe(7000);
});
