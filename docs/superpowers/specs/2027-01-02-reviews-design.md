# Reviews in the App: Design

Ticket HERDRAPP-87. Criteria: its newest `acceptance` comment (AC1 to AC3, AC5 to AC15; AC15 replaces AC4).

## Why

A reviewer cannot see in the app that a review waits for them, and can write one only on the web. cw wants a filter for the
tickets one reviews oneself, and a way to submit the review beside the ticket. Reviews are like comments: they stay, but
cannot be edited once submitted.

**Not wanted:** comments on source code, replies, a "My reviews" filter entry, adding oneself as reviewer from the tab.

## What the server does (checked 2027-01-02)

Checked on the seeded test server, image `bakers-build/php:next` (built 2027-01-02), as Pascal Glass and Mara Lind, with the
CLI 0.38.0 or JSON:API. The CLI in the run's sandbox has no connection to app.bakers.build, so the writes were not tried
there. Live was read through the bakers tools only.

**1. Can the app read, create, edit, submit, accept and reject a review? Yes.**

| Request | Result |
|---|---|
| `GET /jsonapi/bb_comment/review?filter[ticket_id.id]=…&include=author` | 200: own reviews in every state, others' accepted ones; the assignee also gets submitted and rejected ones. Another person's draft by uuid: 403 |
| `bakers dropsh create bb_comment --bundle review --data …` | Created as a draft. Needs `bb_comment_type`, `body {value, format: "bb_rich"}` and `ticket_id` |
| `POST` with `review_state: "submitted"` | 422 "Reviews must be created as unpublished drafts.": submitting a new text takes two writes |
| `POST` by someone who is not a reviewer | 422 "Only an assigned reviewer may create a review." |
| `PATCH` of the own draft: body, or body and `review_state: "submitted"` at once | 200; `submitted_at` is set |
| `bakers dropsh update bb_comment/review/<uuid>` with a body after submitting | Refused: 403 (500 "Submitted reviews are immutable." by JSON:API) |
| `review_state: "rejected"` / `"accepted"` by the assignee | 200, both tried |
| The same by someone else, or a second decision | 403 with an empty reason |
| A body of blanks | 201: the app has to ask for a text itself |
| Create by a workspace guest, or a plain member | 422 "You may not place this in that tenancy." / 403: the role contributor or lead is needed |

**2. Can the tree know it without a request per ticket? Yes, with two list requests.** `reviewers` comes with the ticket list
as references (no include). `GET bb_comment/review` with `author.id = me`, `ticket_id.closed = 0`, `review_state <> draft`, and
`GET bb_comment/bb_comment` with `bb_comment_type = testing_instruction`, `ticket_id.closed = 0`, each with only its date and
`ticket_id`: 200 with the right rows, 250 to 540 ms. `bakers_change_list` names reviews as `bb_comment`.

**3. Which comment is the approval, and does it start the next run? An ordinary `comment`; it starts nothing.**
Read in the rules of `bb-label-human-review`, `bb-label-human-accept` and the server's source: a person's `comment` newer than
the run's verdict or question is the answer. Under `human-review` it confirms the verdict and authorizes the merge. A submitted
review passes no gate. No server hook starts or wakes a run on a comment, and the docs say so ("do not rely on it to wake an
agent already waiting"). The run that asked stays active until the ticket changes state, so "no active run" cannot mean
"waits for a person": that is why AC15 replaces AC4.

`ticket/commands.js` publishes comments with `bakers_comment_publish`. The server has no such tool ("unknown tool"); it is
`bakers_comment_create`. Nothing uses it today; the approval does, so it is corrected.

## Design

**The module `review/`** stands beside `run/` and knows no other module: reads, writes, what is pending, and what its rows
say. `ticket/` uses its public parts (model, store, presenter) and holds the tab's view, as it does for runs.

**The eye at a ticket.** Shown when the user is among the open ticket's reviewers and has no submitted, accepted or rejected
review whose `submitted_at` is at or after the newest testing instruction's `created`. Without an instruction any such review
ends it. Highlighted (`accent`) with `ready-to-test`, else `muted`. It stands right of the dot. Until both lists were read
there is no eye, so none flashes up; after a failed read the last known ones stay.

The two lists are read at the start, with a full refresh, and when comments changed. Known limit: a closed ticket that is
reopened shows the eye until the next of these reads, even if the user had reviewed it.

**The eye in a project's row.** Count and eye, right of the dot; highlighted when at least one of its tickets is ready.
Tooltips: "3 reviews wait for you, 1 ready. Click to show only these", when on "Click to show all tickets". On: only the
tickets with an eye, `ready-to-test` first, then the newest `created`. With the dot on, both hold. Memory only, and off
by itself once the lists were read and nothing is pending in that project.

**The tab Review**, order 3 after Comments, for reviewers only. From top to bottom:

1. The list, oldest first as in Comments, with the comments' components: author, age, state, text. An own draft has the tool
   *Edit*, which puts it into the field. It is off while the field holds unsaved text ("Save or submit the text below first").
   A submitted review has the menu `...` with *Accept* and *Reject* if the user is the assignee; otherwise no menu.
2. The decision, if one is pending (below).
3. The field with *Save draft* and *Submit review*. It opens with the newest own draft. Blank text is refused in the app, and so
   is one over 100,000 bytes (the text travels as an argument of the CLI).

What is typed stays per ticket, in memory, when another ticket is opened, and no read overwrites it. A new text is submitted
in two writes; if only the second fails, the draft is saved, the field stays on it, and trying again does not create another.
Refusals show the server's words. An empty reason becomes "The server refused this without a reason".

**The decision.** *Approve* (under `human-review` *Approve and merge*) and *Request changes*, with a text field. Shown when the
ticket is open, carries exactly one of the two labels, and one of these holds:

- state `review`, and the newest comment of type `review` says `Status: **OK**`; under `human-accept` only if the newest summary also asks for a decision;
- label `human-accept`, state `working`, and the newest summary's *Next action* holds `**Decision for`;

and no person's `comment` is newer than that verdict or summary. Runs write under a person's account, so the author does not
tell them apart: a comment that begins with a heading (`#`) or with "Runs of this ticket are held" is a run's.

| Button | Comment written |
|---|---|
| Approve and merge | `Approved: I confirm the review verdict and authorize the merge.` |
| Approve, state `working` | `Approved: I accept the result.` |
| Approve, state `review` | `Approved: I confirm the review verdict.` |
| Request changes | `Changes requested:` and the text, which it needs |

A text typed with an approval follows after a blank line. Afterwards the tab says "Sent. An agent that is already waiting does not read
it by itself." and offers the existing *Restart runs...*. Nothing is restarted without the click.

## Left out, for a BAKERS ticket

- A comment does not wake or restart the run that waits for it.
- A decision the user may not make is refused with an empty reason; editing a submitted review by JSON:API answers 500.
- A blank review is accepted.
- No bakers tool writes reviews; the app uses `dropsh`.
- A reviewer with the role guest or member cannot write a review or an approval, though they can be set as reviewer.
