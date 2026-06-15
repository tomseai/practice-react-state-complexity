import { describe, it, expect } from 'vitest';
import {
  ReviewStatus,
  ReviewAction,
  toReviewPhase,
  getReviewCaseActionsState,
  requiredToAdvance,
  type ReviewCaseDto,
  type ItemDto,
  type ActorContext,
  type ReviewPhase,
} from './review-workflow-phases';

// ── fixtures ───────────────────────────────────────────────────────────────
const baseDto: ReviewCaseDto = {
  formattedId: 'CASE-1',
  statusCode: ReviewStatus.Open,
  createdByUid: 'author',
  submittedAt: null,
  description: null,
  assetTag: null,
  subject: null,
  conclusion: null,
  leadReviewerUid: null,
  leadReviewerReviewedAt: null,
  leadReviewerApproved: null,
  ownerUid: null,
  ownerReviewedAt: null,
  ownerApproved: null,
};
const dto = (o: Partial<ReviewCaseDto>): ReviewCaseDto => ({ ...baseDto, ...o });

const actor = (o: Partial<ActorContext> = {}): ActorContext => ({
  uid: 'u',
  isLeadReviewerGroup: false,
  isOwnerGroup: false,
  reviewerItemIds: [],
  ...o,
});

const item = (o: Partial<ItemDto> = {}): ItemDto => ({
  itemId: 1,
  name: null,
  residualRisk: null,
  assignedReviewerUid: null,
  reviewedAt: null,
  approved: null,
  ...o,
});

// ── toReviewPhase: the parse boundary ───────────────────────────────────────
describe('toReviewPhase — reconstruct + validate the phase', () => {
  it('maps an unsubmitted case to draft', () => {
    expect(toReviewPhase(dto({}))).toEqual({ kind: 'draft', authorUid: 'author' });
  });

  it('maps submitted + lead-assigned + not-reviewed to lead_review', () => {
    expect(toReviewPhase(dto({ submittedAt: 'x', leadReviewerUid: 'lead' }))).toEqual({
      kind: 'lead_review',
      authorUid: 'author',
      leadReviewerUid: 'lead',
    });
  });

  it('carries the now-required conclusion onto owner_review', () => {
    const phase = toReviewPhase(
      dto({ submittedAt: 'x', leadReviewerUid: 'lead', ownerUid: 'own', conclusion: 'done' }),
    );
    expect(phase).toEqual({ kind: 'owner_review', ownerUid: 'own', conclusion: 'done' });
  });

  it('FAILS FAST on a contract-breaking combo (owner_review without the required conclusion)', () => {
    expect(() =>
      toReviewPhase(dto({ submittedAt: 'x', leadReviewerUid: 'lead', ownerUid: 'own', conclusion: null })),
    ).toThrow(/conclusion/);
  });

  it('FAILS FAST on Approved without a conclusion', () => {
    expect(() =>
      toReviewPhase(
        dto({
          statusCode: ReviewStatus.Approved,
          submittedAt: 'x',
          leadReviewerUid: 'lead',
          leadReviewerReviewedAt: 'x',
          leadReviewerApproved: true,
          ownerUid: 'own',
          ownerReviewedAt: 'x',
          ownerApproved: true,
          conclusion: null,
        }),
      ),
    ).toThrow(/conclusion/);
  });
});

// ── getReviewCaseActionsState: exhaustive switch on the phase ────────────────
describe('getReviewCaseActionsState — actions per phase × actor', () => {
  const leadReview: ReviewPhase = { kind: 'lead_review', authorUid: 'author', leadReviewerUid: 'lead' };

  it('the lead reviewer may cancel / reject / approve', () => {
    expect(getReviewCaseActionsState(leadReview, actor({ uid: 'lead' }), []).actions).toEqual([
      ReviewAction.Cancel,
      ReviewAction.RejectLeadReview,
      ReviewAction.ApproveLeadReview,
    ]);
  });

  it('the author may edit but has no review actions (authorization negative — meaningful)', () => {
    const s = getReviewCaseActionsState(leadReview, actor({ uid: 'author' }), []);
    expect(s.canFieldEdit).toBe(true);
    expect(s.canItemDelete).toBe(true);
    expect(s.actions).toEqual([]);
  });

  it('a bystander gets nothing', () => {
    expect(getReviewCaseActionsState(leadReview, actor({ uid: 'someone' }), []).actions).toEqual([]);
  });

  it('surfaces per-item review actions for the assigned reviewer', () => {
    const items = [item({ itemId: 7, assignedReviewerUid: 'rev' })];
    const s = getReviewCaseActionsState({ kind: 'reviewer_assignment', conclusion: 'c' }, actor({ uid: 'rev' }), items);
    expect(s.itemActions[7]).toEqual(['Approve', 'Reject']);
  });
});

// ── requiredToAdvance: the derived "what must be filled" rule ────────────────
describe('requiredToAdvance — the transition precondition (UX mirror)', () => {
  it('blocks Submit until the required draft fields are filled', () => {
    const phase: ReviewPhase = { kind: 'draft', authorUid: 'author' };
    const r = requiredToAdvance(phase, dto({}), [])!;
    expect(r.action).toBe(ReviewAction.Submit);
    expect(r.canAdvance).toBe(false);
    expect(r.requirements.filter((x) => !x.met).map((x) => x.field)).toContain('description');
  });

  it('allows Submit once they are filled', () => {
    const phase: ReviewPhase = { kind: 'draft', authorUid: 'author' };
    const r = requiredToAdvance(phase, dto({ description: 'd', assetTag: 'a', subject: 's' }), [])!;
    expect(r.canAdvance).toBe(true);
  });

  it('blocks ApproveLeadReview while an item is unassessed (missing residual risk)', () => {
    const phase: ReviewPhase = { kind: 'lead_review', authorUid: 'author', leadReviewerUid: 'lead' };
    const r = requiredToAdvance(phase, dto({ conclusion: 'c' }), [item({ itemId: 3, residualRisk: null })])!;
    expect(r.canAdvance).toBe(false);
    expect(r.requirements.some((x) => x.field === 'item.3.residualRisk' && !x.met)).toBe(true);
  });

  it('returns null for a phase whose forward action is a claim/close (no field gate)', () => {
    expect(requiredToAdvance({ kind: 'awaiting_lead', authorUid: 'author' }, dto({}), [])).toBeNull();
  });
});

// ── compile-time guarantees (checked by tsc, never executed at runtime) ──────
// The variant MUST carry its phase's required data — these would be compile
// errors, proving the impossible inputs are unconstructable (the negative tests
// you simply cannot write):
//   getReviewCaseActionsState({ kind: 'owner_review' }, actor(), [])             // ❌ ownerUid + conclusion
//   getReviewCaseActionsState({ kind: 'owner_review', ownerUid: 'o' }, …)        // ❌ conclusion
//   toReviewPhase({ statusCode: ReviewStatus.Approved })                         // ❌ DTO incomplete
