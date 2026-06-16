# Claim domain model — Phase 0 (on paper, before any code)

> Insurance Claim Review Console. This document is the *map* of the state space.
> It exists to make state shape visible **before** implementation, so that Phases A–E
> have something concrete to be measured against (and to fail to capture).
>
> Convention: **primary status** is the single backbone state. **Sub-states** are parallel
> axes that live *alongside* the primary status. An event may move the primary status,
> a sub-state, or both.

---

## 1. Primary status states

The single backbone status of a claim. Exactly one of these at any time.

| status         | group          | who holds it             | meaning                                                        | terminal? |
|----------------|----------------|--------------------------|----------------------------------------------------------------|-----------|
| `draft`        | pre-submission | claimant                 | created, not yet submitted; editable by the claimant/handler   | no        |
| `submitted`    | processing     | system (queue)           | sent for processing; awaiting intake                           | no        |
| `triage`       | processing     | handler (intake)         | being sorted/assigned; an intake step                          | no        |
| `needs_info`   | processing     | claimant                 | blocked pending more information from the claimant             | no        |
| `under_review` | processing     | reviewer                 | a reviewer is actively adjudicating                            | no        |
| `approved`     | decision       | system (awaiting payment)| decision = pay; awaits payment execution                       | no        |
| `paid`         | decision       | system                   | payment executed (execution of the approve decision)           | no        |
| `rejected`     | decision       | system (awaiting close)  | decision = deny                                                | no        |
| `closed`       | end            | archive (nobody)         | file closed (reason: paid / rejected / expired)                | **yes\*** |
| `reopened`     | end            | reviewer                 | a closed claim brought back into the workflow                  | no        |

\* `closed` is terminal *until* a `REOPEN` event, which is the only edge out of it.

**Reading the two new columns:**

- **group** traces the lifecycle `pre-submission → processing → decision → end`. Two members
  don't sit cleanly in their box, and that's worth noticing: `paid` is filed under *decision*
  but is really the *execution* of the approve decision (money actually moving — a `payment`
  sub-state away from `approved`); `reopened` is filed under *end* but is the **loop-back
  exception** — it re-enters *processing* (see §2).
- **who holds it** = whose court the ball is in. The **claimant** must act (`draft`,
  `needs_info`); a **staff role** drives it (`triage`, `under_review`, `reopened`); or it
  **waits on the system** / a webhook / expiry (`submitted`, `approved`, `paid`, `rejected`,
  `closed`). Most impossible states are a status whose *holder* contradicts a sub-state — e.g.
  the ball is "with the claimant" (`needs_info`) yet a reviewer-only sub-state advanced.

---

## 2. Primary transition graph

Events drive transitions. `-` = event illegal from that state (should be structurally
impossible, not a runtime `if`). This is the table Phase C will reimplement by hand and
Phase E will hand to XState.

```text
state \ event | SUBMIT | START_TRIAGE | REQUEST_INFO | PROVIDE_INFO | START_REVIEW | APPROVE | REJECT | MARK_PAID | CLOSE | REOPEN
--------------|--------|--------------|--------------|--------------|--------------|---------|--------|-----------|-------|-------
draft         | submit | -            | -            | -            | -            | -       | -      | -         | -     | -
submitted     | -      | triage       | -            | -            | -            | -       | -      | -         | -     | -
triage        | -      | -            | needs_info   | -            | under_review | -       | reject | -         | -     | -
needs_info    | -      | -            | -            | triage       | -            | -       | reject | -         | -     | -
under_review  | -      | -            | needs_info   | -            | -            | approved| reject | -         | -     | -
approved      | -      | -            | -            | -            | -            | -       | -      | paid      | -     | -
paid          | -      | -            | -            | -            | -            | -       | -      | -         | closed| -
rejected      | -      | -            | -            | -            | -            | -       | -      | -         | closed| -
closed        | -      | -            | -            | -            | -            | -       | -      | -         | -     | reopened
reopened      | -      | -            | -            | -            | under_review | -       | reject | -         | -     | -
```

Diagram form:

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> submitted: SUBMIT
    submitted --> triage: START_TRIAGE
    triage --> needs_info: REQUEST_INFO
    needs_info --> triage: PROVIDE_INFO
    triage --> under_review: START_REVIEW
    triage --> rejected: REJECT
    needs_info --> rejected: REJECT
    under_review --> needs_info: REQUEST_INFO
    under_review --> approved: APPROVE
    under_review --> rejected: REJECT
    approved --> paid: MARK_PAID
    paid --> closed: CLOSE
    rejected --> closed: CLOSE
    closed --> reopened: REOPEN
    reopened --> under_review: START_REVIEW
    reopened --> rejected: REJECT
    closed --> [*]
```

**Resolved decisions (2026-06-01 review):**
- ✅ `needs_info` is a **standalone primary status** (not a flag) — it blocks the backbone and
  hands the ball to the claimant.
- ✅ `reopened` re-enters at **`under_review`** — a reopened file goes straight back to a
  reviewer (already encoded in the table/diagram above).
- ✅ `MARK_PAID` is fired by a **payment webhook (system)** — hence the Phase F "payment webhook
  out of order" scenario.
- ↪ `submitted → triage`: not raised at the review; default stands — a **manual** `START_TRIAGE`
  (not auto-advance). Revisit only if it bites.
- Authorization model: **ABAC** (permissions + attributes) — see §4.

---

## 3. Parallel sub-states

These live *alongside* the primary status. Each is an independent axis — the combinatorial
product of all axes is where most impossible states hide (Section 6).

```mermaid
stateDiagram-v2
    direction LR
    state "documents" as doc {
        [*] --> missing
        missing --> uploaded: UPLOAD
        uploaded --> verified: VERIFY
        uploaded --> rejected: REJECT_DOC
        rejected --> uploaded: RE_UPLOAD
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "payment" as pay {
        [*] --> not_started
        not_started --> pending: START_PAYMENT
        pending --> paid: PAYMENT_OK
        pending --> failed: PAYMENT_FAILED
        failed --> pending: RETRY
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "fraud_check" as fraud {
        [*] --> idle
        idle --> running: START_CHECK
        running --> cleared: CLEARED
        running --> flagged: FLAGGED
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "user_edit" as edit {
        [*] --> clean
        clean --> dirty: EDIT
        dirty --> saving: SAVE
        saving --> clean: SAVE_OK
        saving --> error: SAVE_FAILED
        error --> saving: RETRY
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "network" as net {
        [*] --> online
        online --> offline: CONNECTION_LOST
        offline --> reconnecting: RECONNECT
        reconnecting --> online: RECONNECTED
        reconnecting --> offline: RECONNECT_FAILED
    }
```

| axis          | states                                          | owns it                  |
|---------------|-------------------------------------------------|--------------------------|
| `documents`   | missing / uploaded / verified / rejected        | claimant + reviewer      |
| `payment`     | not_started / pending / failed / paid           | system (payment service) |
| `fraud_check` | idle / running / flagged / cleared              | system (async job)       |
| `user_edit`   | clean / dirty / saving / error                  | client (this UI)         |
| `network`     | online / offline / reconnecting                 | client (environment)     |

Note the **ownership split**: `payment` and `fraud_check` are driven by *server/system*
events that can arrive at any time (the async-chaos surface), while `user_edit` and
`network` are *client-local*. The primary status is driven by *human role actions*.
Three different clocks — that mismatch is the whole project.

---

## 4. Authorization — ABAC (decided 2026-06-01)

**Decision:** authorize on **permissions + attributes (ABAC)**, not on hardcoded role names.
A role (`reviewer`, `claims_handler`, `claimant`) is only a convenient *bundle* of permissions;
the guard never checks the role name — it checks the required permission **plus** attributes of
the claim and actor.

Baseline permission that gates each event (the role bundle that typically carries it is shown
for orientation only):

| event          | required permission    | typically held by                          |
|----------------|------------------------|--------------------------------------------|
| `SUBMIT`       | `claim:submit`         | claimant, claims_handler                   |
| `START_TRIAGE` | `claim:triage`         | claims_handler                             |
| `REQUEST_INFO` | `claim:request_info`   | claims_handler, reviewer                   |
| `PROVIDE_INFO` | `claim:provide_info`   | claimant                                   |
| `START_REVIEW` | `claim:review`         | reviewer                                   |
| `APPROVE`      | `claim:approve`        | reviewer                                   |
| `REJECT`       | `claim:reject`         | reviewer                                   |
| `MARK_PAID`    | — (system / webhook)   | payment service                            |
| `CLOSE`        | `claim:close`          | claims_handler, reviewer, system (expiry)  |
| `REOPEN`       | `claim:reopen`         | reviewer                                   |

The permission is **necessary but not sufficient** — the guard also checks attributes:

```ts
// authorization = legal-from-status  AND  has-permission  AND  attributes agree
canApprove = (actor, claim) =>
  actor.permissions.has('claim:approve') &&
  claim.amount <= actor.approvalLimit &&   // seniority / delegation limit
  claim.region === actor.region &&         // scope
  claim.fraudCheck === 'cleared' &&        // sub-state consistency (kills impossible #6)
  actor.id !== claim.claimantId            // no self-review / self-approval (impossible #7)
```

The authorization predicate is still a **guard on the transition** (Phase C/D
`claim.guards.ts`) — ABAC only changes *how* the predicate is computed (permission + attributes),
not *where* it lives.

Open follow-ups for the Phase C/D build (not blocking Phase 0): where the permission set is
resolved from (static map vs server), and how attribute limits (`approvalLimit`, `region`) are
sourced.

---

## 5. Time-bound / temporal rules

- **90-day inactivity auto-archive:** any non-terminal claim with no activity for 90 days
  fires a system `CLOSE` with `closeReason = 'expired'`. → status becomes `closed`.
- "Activity" = any event that changed primary status or any sub-state. Needs a
  `lastActivityAt` timestamp on the record.
- Temporal transitions are *system-owned* and arrive without a user present — same async
  hazard class as webhooks. They must be representable as a normal event, not a special case.

---

## 6. Impossible states — the core Phase 0 exercise

The point of the type work in Phase D is to make these **unrepresentable**, not to catch
them with runtime `if (...) throw`. For each impossible state, name (a) the combination and
(b) *why* it's nonsense.

### Seeded (from the plan) — 3

1. **`status = approved` with no `approvedAt` / `approvedBy`.**
   An approval is an event by a person at a time; a variant claiming "approved" must carry
   the proof. Optional fields make this representable; a discriminated union forbids it.

2. **`payment = paid` while `status = draft`.**
   Money moved on a claim nobody submitted, let alone approved. Payment cannot lead the
   primary status; `paid` payment requires the status to have passed `approved`.

3. **`documents = verified` while `status = submitted`.**
   Verification is a review-time act; at `submitted` no reviewer has touched the file, so
   "verified" is premature — a document can be `uploaded` but not yet `verified`.

### Enumerated — 7 more (user-diagnosed, 2026-06-01)

These were diagnosed by the user. They deliberately span **three disciplines**, which is the
key Phase 0 insight — not every impossible state is killed by types:

- **type** — unrepresentable via a discriminated union (Phase D);
- **guard / invariant** — representable but illegal at runtime; blocked by a predicate (Phase C/D);
- **derived rule** — a field-level presentation rule, not persisted domain data (see `state-modeling-patterns.md`).

Hints that guided them (each points at a real bug class, not the answer):

- **Backbone vs sub-state ordering** — a sub-state that ran ahead of the status that should
  gate it (besides payment/documents). Look at `fraud_check`.
- **Missing required companion data** — like #1 but for `rejected`, `paid`, `reopened`,
  `closed`. Which fields must each carry?
- **Terminal-state violations** — what should be *frozen* once `closed`/`rejected`? Think
  `user_edit`.
- **Role/guard contradictions encoded in data** — a record whose stored actor couldn't
  legally have produced it (e.g. an approval attributed to a `claims_handler`).
- **Mutually exclusive sub-states** — a fraud or payment combination that can't coexist
  with a given decision (e.g. `approved` + `fraud_check = flagged`).
- **Reference integrity** — `under_review` with no `reviewerId`; `closed(reason='paid')`
  while `payment ≠ paid`.

Format for each:

```text
N. status=X + sub=Y (+ field Z)
   why impossible: ...
   which Phase D type rule would forbid it: ...
```

4. **`user_edit ∈ {dirty, saving, error}` while `status ∉ {draft, needs_info}`.** *(derived rule)*
   - why impossible: claim content is editable only while the ball is with the claimant
     (`draft`, or `needs_info` to supply requested info). In `submitted` / `triage` /
     `under_review` / … the holder is staff or the system, so the claimant editing it is nonsense.
   - what forbids it: **not** a discriminated-union rule — `user_edit` is a client-local axis
     (§3), not persisted on the claim. Enforced by a **derived rule / guard**: `editable` is
     computed from status.

5. **`status = approved` while `documents ≠ verified`.** *(type)*
   - why impossible: the approval decision rests on verified evidence; approving with
     missing / uploaded / rejected docs means deciding on unproven evidence.
   - what forbids it: **Phase D** — the `approved` variant carries `documents: VerifiedDocs`,
     so it cannot be constructed otherwise. (The `UPLOAD_DOC` *event* at `approved` is the
     matching illegal transition — a Phase C guard / a `-` cell.)

6. **`status = approved` while `fraud_check = flagged`.** *(guard / invariant)*
   - why impossible: you cannot approve a claim the fraud system has flagged; the flag must be
     resolved (`cleared`) before a pay decision.
   - what forbids it: **cross-axis invariant / guard** — `canApprove` requires
     `fraud_check = cleared`. Hard to make a pure type rule; it's a guard (Phase C/D).

7. **`status = under_review` with no `reviewerId`.** *(type)*
   - why impossible: "actively adjudicating" with nobody assigned is contradictory — a review
     is defined by who performs it.
   - what forbids it: **Phase D** — variant `{ kind:'under_review', reviewerId: UserId, … }`;
     without `reviewerId` it cannot be constructed. (Related **invariant**, not a type:
     `reviewerId ≠ claimantId` — no self-review.)

8. **`status = closed` with no `closeReason`.** *(type)*
   - why impossible: every closure has a reason; a closed file with no reason is untraceable
     and unreportable.
   - what forbids it: **Phase D** — variant
     `{ kind:'closed', closedAt, closeReason: 'paid'|'rejected'|'expired' }`.

9. **`status = closed`, `closeReason = 'rejected'`, while `payment = paid`.** *(invariant)*
   - why impossible: a rejected claim moved no money; if `payment = paid` the file must have
     gone `approved → paid → closed(reason='paid')`, not `'rejected'`. `closeReason` and the
     payment axis contradict each other.
   - what forbids it: **cross-field invariant / referential integrity** — couples `closeReason`
     to the payment axis; not a single-variant type rule.

10. **`status = reopened` with no `reopenReason`.** *(type)*
    - why impossible: reopening a closed file is exceptional and always has a cause (appeal,
      new evidence, error correction); with no recorded reason it's unauditable.
    - what forbids it: **Phase D** — variant `{ kind:'reopened', reopenedAt, reopenReason: string }`.

**Tally by discipline:** type → 1 (seed), 4 of these (5, 7, 8, 10); guard/invariant → 6, 9 (+ the
self-review note on 7); derived rule → 4. *Rejected candidate:* `submitted` + `network = offline`
is a normal state, not impossible — losing the connection at any status is legal; "SUBMIT while
offline" is an async-transition concern for **Phase F**, not §6.

---

## 7. What each phase will do with this map

- **Phase A** (naive `useState`): will *fail* to encode most of Section 2 and 6 — bugs by design.
- **Phase B** (`useReducer`): events from Section 2 become a typed union; transition rules
  still scattered.
- **Phase C** (manual transition table): Section 2's table, encoded by hand + guards (Sec. 4)
  + temporal effects (Sec. 5). The "I'm hand-rolling a state machine" pain lands here.
- **Phase D** (discriminated unions): kills Section 6's impossible states at compile time.
- **Phase E** (XState v5): Sections 2–4 become declarative; sub-states (Sec. 3) become
  parallel states; Section 5 is represented as a normal system event (`EXPIRE`) fired by an
  external clock/checker, not as a long in-process delay.
- **Phase F** (async chaos): stresses the ownership split in Section 3 (three clocks).
