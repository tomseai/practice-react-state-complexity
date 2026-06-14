import { test, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────────
// Phase F / F3 — session expiry mid-transition (401).
//
// CLM-4010 looks approvable locally (under_review, cleared, in-region), so the
// Approve button is enabled. But while the 2s approve POST is in flight the
// session expires, and the server answers 401.
//
// A 401 is a DIFFERENT animal from 409 (concurrent edit) and 500 (server error):
//   • 500 → retry        (the request may succeed next time)
//   • 409 → reconcile    (the claim changed → adopt the server's current state)
//   • 401 → re-authenticate (the ACTOR's credential lapsed — not the claim, not
//                            the request; a blind retry just 401s again, and the
//                            claim is unchanged so there is nothing to reconcile)
//
// Desired: the UI surfaces a distinct RE-AUTH affordance (sign in again) rather
// than folding the 401 into the generic retryable error path — and it does NOT
// reconcile the claim away (the record never changed).
//
// RED until F3 is fixed: today the 401 is thrown as a generic
// `Request failed (401)` and shown as the ordinary APPROVE_FAILED error, with no
// re-auth path.
//
// (The exact modelling — event name, a new state vs a flag, whether Approve
// blocks behind re-auth — is the user's call in diagnosis. This test only pins
// the observable contract: a re-auth prompt appears, and the claim is not
// reconciled away.)
// ─────────────────────────────────────────────────────────────────────────
test('an expired session mid-approve prompts re-auth, not a generic error', async ({ page }) => {
  await page.goto('/claims/CLM-4010');

  const approve = page.getByRole('button', { name: 'Approve' });
  await expect(approve).toBeEnabled();

  await approve.click();

  // The session lapsed → the UI must say so and offer a way to re-authenticate,
  // distinct from a retryable error message.
  await expect(page.getByText(/session (has )?expired/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in again' })).toBeVisible();

  // …and the claim itself never changed (401 ≠ 409): the view stays current,
  // there is nothing to reconcile.
  await expect(page.locator('dd code').first()).toHaveText('under_review');

  // Recovery = re-establish from the server, not resume from the stale snapshot:
  // signing in reloads the claim and clears the prompt, and the view is actionable
  // again (Approve re-enabled on the freshly-loaded, still-approvable claim).
  await page.getByRole('button', { name: 'Sign in again' }).click();
  await expect(page.getByText(/session (has )?expired/i)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Approve' })).toBeEnabled();
  await expect(page.locator('dd code').first()).toHaveText('under_review');
});
