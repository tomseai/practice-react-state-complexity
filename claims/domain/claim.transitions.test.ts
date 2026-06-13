import { describe, it, expect } from 'vitest';
import type { ClaimStatus } from './claim.types';
import { TRANSITIONS, nextStatus, canFire, type ClaimEventType } from './claim.transitions';

// The §2 matrix restated as the source of truth, independent of the
// implementation: every LEGAL (status, event) → next status. Anything NOT listed
// here must be illegal. This is the "transition table = test matrix" lock — edit
// TRANSITIONS wrongly and one of these fails.
const LEGAL: ReadonlyArray<readonly [ClaimStatus, ClaimEventType, ClaimStatus]> = [
  ['draft', 'SUBMIT', 'submitted'],
  ['submitted', 'START_TRIAGE', 'triage'],
  ['triage', 'REQUEST_INFO', 'needs_info'],
  ['triage', 'START_REVIEW', 'under_review'],
  ['triage', 'REJECT', 'rejected'],
  ['needs_info', 'PROVIDE_INFO', 'triage'],
  ['needs_info', 'REJECT', 'rejected'],
  ['under_review', 'REQUEST_INFO', 'needs_info'],
  ['under_review', 'APPROVE', 'approved'],
  ['under_review', 'REJECT', 'rejected'],
  ['approved', 'MARK_PAID', 'paid'],
  ['paid', 'CLOSE', 'closed'],
  ['rejected', 'CLOSE', 'closed'],
  ['closed', 'REOPEN', 'reopened'],
  ['reopened', 'START_REVIEW', 'under_review'],
  ['reopened', 'REJECT', 'rejected'],
];

const ALL_STATUSES: readonly ClaimStatus[] = [
  'draft', 'submitted', 'triage', 'needs_info', 'under_review',
  'approved', 'paid', 'rejected', 'closed', 'reopened',
];
const ALL_EVENTS: readonly ClaimEventType[] = [
  'SUBMIT', 'START_TRIAGE', 'REQUEST_INFO', 'PROVIDE_INFO', 'START_REVIEW',
  'APPROVE', 'REJECT', 'MARK_PAID', 'CLOSE', 'REOPEN',
];

describe('claim transition table (§2)', () => {
  it.each(LEGAL)('%s + %s → %s', (status, event, expected) => {
    expect(nextStatus(status, event)).toBe(expected);
    expect(canFire(status, event)).toBe(true);
  });

  it('every (status, event) not in the legal set is illegal', () => {
    const legal = new Set(LEGAL.map(([s, e]) => `${s}:${e}`));
    for (const s of ALL_STATUSES) {
      for (const e of ALL_EVENTS) {
        if (legal.has(`${s}:${e}`)) continue;
        expect(nextStatus(s, e), `${s} + ${e} should be illegal`).toBeNull();
        expect(canFire(s, e)).toBe(false);
      }
    }
  });

  it('has exactly the §2 set of legal transitions (no extras)', () => {
    const count = ALL_STATUSES.reduce((n, s) => n + Object.keys(TRANSITIONS[s]).length, 0);
    expect(count).toBe(LEGAL.length);
  });

  it('terminal-ish statuses have only their single exit', () => {
    expect(Object.keys(TRANSITIONS.paid)).toEqual(['CLOSE']);
    expect(Object.keys(TRANSITIONS.rejected)).toEqual(['CLOSE']);
    expect(Object.keys(TRANSITIONS.closed)).toEqual(['REOPEN']);
  });
});
