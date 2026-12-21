// The web ticket page's placement (bakers.build, bb_ticket full display), copied from bakers-build
// `next` 5b8874c1 the way bakers-ui tests/Entity/ticket/web-placement.ts reads it:
//   config/sync/core.entity_view_display.bb_ticket.bb_ticket.full.yml (canvas, inspector),
//   TicketDocuments::labels() (documents), TicketInspectorRows (code),
//   TicketInspectorRows::PROPERTY_BLOCKS (properties as drawn, their rows, relations),
//   and the bakers-ui ticket screens: the ticket-scope tabs by weight (Screen/*.ts), the Testing
//   screen (ticket-testing.ts), the Overview's actions (ticket-content-screen.ts actions()) and
//   the edit form's fields (Form/edit.ts declareEditForm).
// herdr-app cannot read bakers-build in CI: a web redesign shows up here only when this copy is
// refreshed (README, Terminal deviations).
export const WEB_SOURCE = "bakers-build next 5b8874c1";

export const WEB_PLACEMENT: Record<string, string[]> = {
  canvas: ["Description", "Sub-tickets", "Acceptance criteria", "Runs", "Documents"],
  documents: ["Spec", "Plan", "Test plan", "Review"],
  inspector: ["Reviews", "TICKET_OVERVIEW_SIDEBAR", "Properties", "Relations", "Code", "Billing"],
  reviews: ["Write", "List"],
  // TicketInspectorRows::PROPERTY_BLOCKS: the rows as drawn, then Relations (collapsed).
  properties: [
    "assignee_user_id",
    "reviewers",
    "ticket_type",
    "priority",
    "labels",
    "conductor_id",
    "recipe",
    "time_estimate",
    "time_logged",
  ],
  "property-rows": [
    "assignee_user_id reviewers",
    "ticket_type priority labels",
    "conductor_id recipe",
    "time_estimate time_logged",
  ],
  relations: ["parent_id", "blocked_by", "origin"],
  code: ["branch_name", "base_branch", "environments", "env_vars", "deployments"],
  tabs: ["Overview", "Testing", "Runs", "Markdown"],
  testing: ["Instruction", "Test links", "TICKET_TESTING_SIDEBAR"],
  actions: [
    "Edit",
    "Cancel ticket",
    "Freeze",
    "Restart runs",
    "Addons",
    "Copy identifier",
    "Copy link",
  ],
  edit: [
    "Assignee",
    "Reviewers",
    "Runner",
    "Estimate",
    "Spent",
    "Parent",
    "Type",
    "Recipe",
    "Labels",
  ],
};
