// ─────────────────────────────────────────────────────────────────────────
// Worked example — "implicit phase in nullable fields" turned into an explicit
// discriminated-union phase, with the invariant protected at the right layers.
//
// Generic, re-expressed from a common real-world shape (a multi-stage approval
// workflow: author → lead reviewer → owner → per-item reviewers → close). NOT tied
// to any specific codebase. It demonstrates, end to end:
//
//   1. ReviewPhase            — the phase as a discriminated union (carries its
//                               phase's required data, incl. progressively-required
//                               user fields like `conclusion`).
//   2. toReviewPhase(dto)     — the PARSE BOUNDARY: reconstruct + validate the phase
//                               ONCE from the loose nullable DTO; fail fast on an
//                               impossible combo (the structural-invariant check).
//   3. getReviewCaseActions…  — actions as an EXHAUSTIVE switch on the phase (no
//                               field-probing; `assertNever` locks coverage).
//   4. requiredToAdvance      — the derived "what must be filled to fire the next
//                               action" rule (the transition precondition's UX mirror).
//
// See notes/state-modeling-patterns.md ("implicit phase…" + "conditional/progressive
// requiredness") and notes/state-kinds-synthesis.md §5 ("protecting the invariant").
// ─────────────────────────────────────────────────────────────────────────

// ── 1. wire DTO: the loose, all-nullable shape the backend sends ───────────
export enum ReviewStatus {
  Open = 1,
  Cancelled = 2,
  Approved = 3,
  Rejected = 4,
  Implemented = 5,
}

export type ItemDto = {
  itemId: number; // identity (always present)
  name: string | null;
  residualRisk: number | null;
  assignedReviewerUid: string | null;
  reviewedAt: string | null;
  approved: boolean | null;
};

export type ReviewCaseDto = {
  formattedId: string | null;
  statusCode: ReviewStatus;
  createdByUid: string | null;
  submittedAt: string | null;
  // user-entered fields that become required by status (progressive requiredness)
  description: string | null;
  assetTag: string | null;
  subject: string | null;
  conclusion: string | null;
  // system fields the transitions set
  leadReviewerUid: string | null;
  leadReviewerReviewedAt: string | null;
  leadReviewerApproved: boolean | null;
  ownerUid: string | null;
  ownerReviewedAt: string | null;
  ownerApproved: boolean | null;
};

// ── 2. the phase as a discriminated union ──────────────────────────────────
// Each variant carries exactly the data guaranteed present in that phase —
// including progressively-required user fields once they became mandatory.
export type ReviewPhase =
  | { kind: 'terminal' }
  | { kind: 'draft'; authorUid: string }
  | { kind: 'awaiting_lead'; authorUid: string }
  | { kind: 'lead_review'; authorUid: string; leadReviewerUid: string }
  | { kind: 'awaiting_owner' }
  | { kind: 'owner_review'; ownerUid: string; conclusion: string } // conclusion now required…
  | { kind: 'reviewer_assignment'; conclusion: string }
  | { kind: 'closing'; ownerUid: string; conclusion: string }; // …and stays (accumulate)

function assertNever(x: never): never {
  throw new Error(`unexpected variant: ${JSON.stringify(x)}`);
}

// fail-fast: a field the phase REQUIRES must be present — and narrow it to non-null.
function required<T>(value: T | null | undefined, caseId: string | null, field: string): NonNullable<T> {
  if (value === null || value === undefined || value === '') {
    throw new Error(`case ${caseId}: '${field}' is required at this status but missing`);
  }
  return value as NonNullable<T>;
}

// ── the PARSE BOUNDARY ─────────────────────────────────────────────────────
// Runs the order-dependent field-probing ONCE, here, and returns a typed phase.
// Validates required-by-status fields (throws on a contract-breaking combo). This
// is the FE mirror of the DB's conditional CHECK constraints; it is NOT the
// transition gate (that's the server's authority).
export function toReviewPhase(c: ReviewCaseDto): ReviewPhase {
  if (
    c.statusCode === ReviewStatus.Implemented ||
    c.statusCode === ReviewStatus.Rejected ||
    c.statusCode === ReviewStatus.Cancelled
  ) {
    return { kind: 'terminal' };
  }

  const authorUid = required(c.createdByUid, c.formattedId, 'createdByUid');

  if (!c.submittedAt) return { kind: 'draft', authorUid };
  if (!c.leadReviewerUid) return { kind: 'awaiting_lead', authorUid };

  // conclusion is NOT yet required here — the user fills it during lead review
  if (!c.ownerUid && !c.leadReviewerReviewedAt) {
    return { kind: 'lead_review', authorUid, leadReviewerUid: c.leadReviewerUid };
  }

  if (!c.ownerUid && c.leadReviewerReviewedAt && c.leadReviewerApproved) {
    return { kind: 'awaiting_owner' };
  }

  // from owner_review onward, conclusion MUST be present → validate + carry it
  if (c.ownerUid && !c.ownerReviewedAt) {
    return {
      kind: 'owner_review',
      ownerUid: c.ownerUid,
      conclusion: required(c.conclusion, c.formattedId, 'conclusion'),
    };
  }

  if (c.statusCode === ReviewStatus.Open && c.ownerApproved) {
    return { kind: 'reviewer_assignment', conclusion: required(c.conclusion, c.formattedId, 'conclusion') };
  }

  if (c.statusCode === ReviewStatus.Approved) {
    return {
      kind: 'closing',
      ownerUid: required(c.ownerUid, c.formattedId, 'ownerUid'),
      conclusion: required(c.conclusion, c.formattedId, 'conclusion'),
    };
  }

  // every reachable combo is mapped above → anything here is the BE breaking its contract
  throw new Error(`case ${c.formattedId}: unmappable phase`);
}

// ── 3. actions as an exhaustive switch on the phase ────────────────────────
export enum ReviewAction {
  Submit = 'Submit',
  Delete = 'Delete',
  AcceptLeadReview = 'AcceptLeadReview',
  Cancel = 'Cancel',
  RejectLeadReview = 'RejectLeadReview',
  ApproveLeadReview = 'ApproveLeadReview',
  AcceptOwner = 'AcceptOwner',
  RejectOwner = 'RejectOwner',
  ApproveOwner = 'ApproveOwner',
  AcceptReviewer = 'AcceptReviewer',
  Close = 'Close',
}

export enum ItemReviewAction {
  Approve = 'Approve',
  Reject = 'Reject',
}

export type ActorContext = {
  uid: string;
  isLeadReviewerGroup: boolean;
  isOwnerGroup: boolean;
  reviewerItemIds: number[];
};

export type ReviewActionsState = {
  canFieldEdit: boolean;
  canItemAddEdit: boolean;
  canItemDelete: boolean;
  actions: ReviewAction[];
  itemActions: Record<number, ItemReviewAction[]>;
};

const disabledActionsState: ReviewActionsState = {
  canFieldEdit: false,
  canItemAddEdit: false,
  canItemDelete: false,
  actions: [],
  itemActions: {},
};

function itemActionsFor(items: ItemDto[], uid: string): Record<number, ItemReviewAction[]> {
  return items.reduce<Record<number, ItemReviewAction[]>>((acc, it) => {
    if (it.assignedReviewerUid && !it.reviewedAt && uid === it.assignedReviewerUid) {
      acc[it.itemId] = [ItemReviewAction.Approve, ItemReviewAction.Reject];
    }
    return acc;
  }, {});
}

function hasUnassignedItem(items: ItemDto[], actor: ActorContext): boolean {
  return items.some((it) => !it.assignedReviewerUid && actor.reviewerItemIds.includes(it.itemId));
}

export function getReviewCaseActionsState(
  phase: ReviewPhase,
  actor: ActorContext,
  items: ItemDto[],
): ReviewActionsState {
  const base: ReviewActionsState = { ...disabledActionsState, itemActions: itemActionsFor(items, actor.uid) };

  switch (phase.kind) {
    case 'terminal':
      return base;

    case 'draft':
      return actor.uid === phase.authorUid
        ? {
            ...base,
            canFieldEdit: true,
            canItemAddEdit: true,
            canItemDelete: true,
            actions: [ReviewAction.Submit, ReviewAction.Delete],
          }
        : base;

    case 'awaiting_lead': {
      const isAuthor = actor.uid === phase.authorUid;
      return {
        ...base,
        canFieldEdit: isAuthor,
        canItemAddEdit: isAuthor,
        canItemDelete: isAuthor,
        actions: actor.isLeadReviewerGroup ? [ReviewAction.AcceptLeadReview] : [],
      };
    }

    case 'lead_review': {
      const isAuthor = actor.uid === phase.authorUid;
      const isLead = actor.uid === phase.leadReviewerUid;
      return {
        ...base,
        canFieldEdit: isAuthor || isLead,
        canItemAddEdit: isAuthor || isLead,
        canItemDelete: isAuthor, // lead can't delete (matches the source behaviour)
        actions: isLead
          ? [ReviewAction.Cancel, ReviewAction.RejectLeadReview, ReviewAction.ApproveLeadReview]
          : [],
      };
    }

    case 'awaiting_owner':
      return { ...base, actions: actor.isOwnerGroup ? [ReviewAction.AcceptOwner] : [] };

    case 'owner_review':
      return actor.uid === phase.ownerUid
        ? { ...base, canFieldEdit: true, actions: [ReviewAction.RejectOwner, ReviewAction.ApproveOwner] }
        : base;

    case 'reviewer_assignment':
      return { ...base, actions: hasUnassignedItem(items, actor) ? [ReviewAction.AcceptReviewer] : [] };

    case 'closing':
      return actor.uid === phase.ownerUid ? { ...base, actions: [ReviewAction.Close] } : base;

    default:
      return assertNever(phase);
  }
}

// ── 4. the derived "what's required to advance" rule ───────────────────────
// The transition precondition's UX mirror: which fields must be filled before the
// phase's forward action can fire. Same field set the server gate enforces; here
// it gates the button + shows what's missing, BEFORE the transition.
export type FieldRequirement = { field: string; label: string; met: boolean };

export type AdvanceReadiness = {
  action: ReviewAction;
  requirements: FieldRequirement[];
  canAdvance: boolean;
};

const text = (field: string, label: string, v: string | null | undefined): FieldRequirement => ({
  field,
  label,
  met: v !== null && v !== undefined && v.trim() !== '',
});

const num = (field: string, label: string, v: number | null | undefined): FieldRequirement => ({
  field,
  label,
  met: v !== null && v !== undefined,
});

const readiness = (action: ReviewAction, requirements: FieldRequirement[]): AdvanceReadiness => ({
  action,
  requirements,
  canAdvance: requirements.every((r) => r.met),
});

export function requiredToAdvance(
  phase: ReviewPhase,
  c: ReviewCaseDto,
  items: ItemDto[],
): AdvanceReadiness | null {
  switch (phase.kind) {
    case 'draft':
      return readiness(ReviewAction.Submit, [
        text('description', 'Description', c.description),
        text('assetTag', 'Asset tag', c.assetTag),
        text('subject', 'Subject', c.subject),
      ]);

    case 'lead_review':
      // lead may approve only once there is a conclusion + every item is assessed
      return readiness(ReviewAction.ApproveLeadReview, [
        text('conclusion', 'Conclusion', c.conclusion),
        ...items.map((it) =>
          num(`item.${it.itemId}.residualRisk`, `Residual risk — ${it.name ?? it.itemId}`, it.residualRisk),
        ),
      ]);

    case 'owner_review':
      return readiness(ReviewAction.ApproveOwner, [text('conclusion', 'Conclusion', c.conclusion)]);

    // phases whose forward action is a claim/close, not a fill-then-advance
    case 'terminal':
    case 'awaiting_lead':
    case 'awaiting_owner':
    case 'reviewer_assignment':
    case 'closing':
      return null;

    default:
      return assertNever(phase);
  }
}
