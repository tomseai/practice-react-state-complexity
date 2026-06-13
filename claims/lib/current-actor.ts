import type { Actor, Permission } from '@/domain/claim.guards';

// Mock signed-in reviewer. There's no auth yet (Auth.js is a later concern); the
// UI reads this as "who is acting". Broad permissions + a high approval limit +
// region EU so the seeded EU claims are actionable; a distinct id so the actor is
// never the claimant (no self-review trips).
export const CURRENT_ACTOR: Actor = {
  id: 'reviewer-you',
  permissions: new Set<Permission>([
    'claim:submit',
    'claim:triage',
    'claim:request_info',
    'claim:provide_info',
    'claim:review',
    'claim:approve',
    'claim:reject',
    'claim:close',
    'claim:reopen',
  ]),
  approvalLimit: 1_000_000,
  region: 'EU',
};
