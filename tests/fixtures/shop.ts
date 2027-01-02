// The acme-shop project of the wireframe frames, served by a fake bakers CLI.
import { bakersLayout } from "../../scripts/layout.js";
import { cli, env, flush, load, mount, sent } from "../harness";
import { jsonapiServer, ref, type Resource } from "./jsonapi-server";

export const NOW = Date.now();
const ago = (min: number) => new Date(NOW - min * 60000).toISOString();
export const list = [
  {
    id: "u41",
    identifier: "SHOP-41",
    title: "Checkout fails with an empty cart",
    state: "working",
    labels: ["Question", "checkout"],
    frozen: true,
    frozen_at: ago(35),
    closed: false,
  },
  {
    id: "u56",
    identifier: "SHOP-56",
    title: "Show delivery date on the product page",
    state: "plan",
    labels: [],
    frozen: false,
    closed: false,
  },
  {
    id: "u57",
    identifier: "SHOP-57",
    title: "Q one",
    state: "qualification",
    labels: [],
    frozen: false,
    closed: false,
  },
  {
    id: "u58",
    identifier: "SHOP-58",
    title: "W one",
    state: "working",
    labels: [],
    frozen: false,
    closed: false,
  },
  {
    id: "u59",
    identifier: "SHOP-59",
    title: "W two",
    state: "working",
    labels: [],
    frozen: false,
    closed: false,
  },
  {
    id: "u60",
    identifier: "SHOP-60",
    title: "Q two",
    state: "qualification",
    labels: [],
    frozen: false,
    closed: false,
  },
  {
    id: "u49",
    identifier: "SHOP-49",
    title: "Old",
    state: "done",
    labels: [],
    frozen: false,
    closed: true,
  },
];
export const read: Record<string, any> = {
  u41: {
    type: "bug",
    recipe: "matt",
    runner: "c1",
    branch_name: "shop-41-checkout-empty-cart",
    base_branch: "main",
    priority: 2,
    time_estimate: 28800,
    origin: "https://support.example/cases/812",
    parent: null,
    links: [{ uri: "https://git.example/acme/shop/merge_requests/91", title: "MR !91" }],
    description:
      "Placing an order with an empty cart returns a 500 instead of a friendly page. Reported by support three times this week.\n\n**Acceptance**\n\n- An empty cart never reaches the checkout controller.\n- The customer sees a page, not an error.",
    comments: [
      {
        id: "c1",
        type: "qualification",
        author: "Claude Code",
        created: ago(120),
        body: "Reproduced: POST /checkout with the id of an empty cart returns 500 from CheckoutController::start.",
      },
      {
        id: "c2",
        type: "comment",
        author: "You",
        created: ago(60),
        body: "Agreed, fix it in the checkout controller, not in the cart.",
      },
      {
        id: "c3",
        type: "question",
        author: "Claude Code",
        created: ago(35),
        body: "Should an empty cart redirect to the shop home, or show the empty-cart page with suggestions?",
      },
    ],
  },
  u56: {
    comments: [
      {
        id: "p1",
        type: "plan",
        author: "Claude Code",
        created: ago(12),
        body: "## Plan\n\nShow the date.",
      },
    ],
  },
};

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * The project as JSON:API resources, as the bakers server serves them.
 * @param o tickets, activity, runners or projects to use instead of the defaults
 */
function resources(
  o: {
    tickets?: any[];
    activity?: any[];
    runners?: any[];
    machines?: any[]; // { id, name, host_key?, address?, max?, taken?, owner?, ... }
    // { id, name, key, workspace?: { id, name, slug? } | null, description?, repository?, env_vars?,
    //   leaveOut?: attributes the server does not serve to this reader }
    projects?: any[];
    environments?: any[]; // { id, name, project, tier?, branch?, base_url? }
    users?: any[];
    // { id, title?, state, created?, project?, runner?, owner?,
    //   runs?: [{ id, n, state, executor?, runtime?, closed?, folder?, kept? }] },
    // n: the run's number, which grows with every run; closed, kept: undefined models a server that
    // does not serve the field
    threads?: any[];
    // terms of the project's workspace w1 no ticket carries, and terms of another workspace
    catalog?: { labels?: string[]; types?: string[] };
    foreign?: { labels?: string[]; types?: string[] };
  } = {},
): Resource[] {
  const tickets = o.tickets ?? list;
  const out: Resource[] = [];
  const projects = o.projects ?? [
    { id: "p1", name: "acme-shop", key: "ACMESHOP", workspace: { id: "w1", name: "acme" } },
  ];
  const workspaces = new Map<string, any>();
  for (const p of projects) {
    if (p.workspace) workspaces.set(p.workspace.id, p.workspace);
    const attributes: Record<string, any> = {
      name: p.name,
      key: p.key,
      description: p.description ?? null,
      repository: p.repository ?? null,
      ...(p.env_vars ? { env_vars: p.env_vars } : {}),
    };
    for (const k of p.leaveOut ?? []) delete attributes[k];
    out.push({
      type: "bb_project--bb_project",
      id: p.id,
      attributes,
      relationships: {
        group_id: { data: p.workspace ? ref("bb_group--bb_group", `g-${p.workspace.id}`) : null },
      },
    });
  }
  for (const e of o.environments ?? [])
    out.push({
      type: "bb_environment--bb_environment",
      id: e.id,
      attributes: {
        name: e.name,
        tier: e.tier ?? null,
        branch: e.branch ?? null,
        base_url: e.base_url ?? null,
      },
      relationships: { project_id: { data: ref("bb_project--bb_project", e.project) } },
    });
  for (const [id, w] of workspaces) {
    out.push({
      type: "bb_group--bb_group",
      id: `g-${id}`,
      attributes: w.group ? { name: w.group } : {},
      relationships: { workspace_id: { data: ref("bb_workspace--bb_workspace", id) } },
    });
    out.push({
      type: "bb_workspace--bb_workspace",
      id,
      attributes: { name: w.name, slug: w.slug ?? w.name },
    });
  }
  const terms = new Map<string, Resource>();
  const term = (bundle: string, name: string, workspace = "w1") => {
    const id = workspace === "w1" ? `${bundle}-${name}` : `${bundle}-${workspace}-${name}`;
    if (!terms.has(id))
      terms.set(id, {
        type: `bb_term--${bundle}`,
        id,
        attributes: { name },
        relationships: {
          workspace_id: { data: ref("bb_workspace--bb_workspace", workspace) },
        },
      });
    return ref(`bb_term--${bundle}`, id);
  };
  for (const [set, workspace] of [
    [o.catalog, "w1"],
    [o.foreign, "w2"],
  ] as const) {
    for (const l of set?.labels ?? []) term("label", l, workspace);
    for (const t of set?.types ?? []) term("type", t, workspace);
  }
  for (const t of tickets) {
    const extra = read[t.id] ?? {};
    const comments = extra.comments ?? [];
    const runs =
      t.id === "u41"
        ? [
            {
              id: "r1",
              state: "running",
              agent: "claude",
              started_at: iso(NOW - 3600000),
              closed: false,
              runner: "c1",
            },
          ]
        : (t.runs ?? []);
    for (const c of comments)
      out.push({
        type: "bb_comment--bb_comment",
        id: c.id,
        attributes: {
          bb_comment_type: c.type,
          body: { value: c.body, format: "bb_rich" },
          created: c.created,
          changed: c.changed ?? c.created,
          author_name: c.author,
        },
        relationships: { ticket_id: { data: ref("bb_ticket--bb_ticket", t.id) } },
      });
    for (const r of runs)
      out.push({
        type: "bb_run--ticket",
        id: r.id,
        attributes: {
          state: r.state,
          agent: r.agent,
          started_at: r.started_at,
          drupal_internal__id: r.number ?? null,
          state_at_start: r.step ?? null,
          closed_date: r.ended_at ?? null,
          closed: r.closed,
          executor: r.executor ?? null,
          changed: r.changed ?? iso(NOW - 60000),
          worktree_path: r.folder ?? null,
          runtime: r.runtime ?? null,
          // error_log_bytes: undefined models a server that does not serve the field
          ...("error_bytes" in r && r.error_bytes === undefined
            ? {}
            : { error_log_bytes: r.error_bytes ?? null }),
        },
        relationships: {
          ticket_id: { data: ref("bb_ticket--bb_ticket", t.id) },
          conductor_id: { data: r.runner ? ref("bb_conductor--bb_conductor", r.runner) : null },
        },
      });
    out.push({
      type: "bb_ticket--bb_ticket",
      id: t.id,
      attributes: {
        identifier: t.identifier,
        title: t.title,
        state: t.state,
        workflow: "bb_work",
        frozen: Boolean(t.frozen),
        frozen_at: t.frozen_at ?? null,
        closed: Boolean(t.closed),
        closed_date: t.closed ? iso(NOW - 2 * 86400000) : null,
        created: t.created ?? iso(NOW - 3600000),
        changed: t.changed ?? iso(NOW - 60000),
        description: { value: extra.description ?? "", format: "bb_rich" },
        branch_name: extra.branch_name ?? null,
        base_branch: extra.base_branch ?? null,
        priority: extra.priority ?? null,
        time_estimate: extra.time_estimate ?? null,
        origin: extra.origin ?? null,
        time_logged: extra.time_logged ?? null,
        links: extra.links ?? [],
        assignee_name: t.assignee_name ?? null,
        claim_machine: t.claim_machine ?? null,
      },
      relationships: {
        project_id: { data: ref("bb_project--bb_project", t.project ?? "p1") },
        labels: { data: (t.labels ?? []).map((l: string) => term("label", l)) },
        ticket_type: { data: (t.type ?? extra.type) ? term("type", t.type ?? extra.type) : null },
        recipe: { data: extra.recipe ? term("recipe", extra.recipe) : null },
        conductor_id: {
          data:
            (t.runner ?? extra.runner)
              ? ref("bb_conductor--bb_conductor", t.runner ?? extra.runner)
              : null,
        },
        parent_id: {
          data: t.parent
            ? ref("bb_ticket--bb_ticket", t.parent)
            : extra.parent
              ? ref("bb_ticket--bb_ticket", `parent-${extra.parent.identifier}`)
              : null,
        },
        assignee_user_id: { data: extra.assignee ? ref("user--user", extra.assignee) : null },
        reviewers: { data: (extra.reviewers ?? []).map((u: string) => ref("user--user", u)) },
        blocked_by: {
          data: (t.blocked_by ?? extra.blocked_by ?? []).map((t: string) =>
            ref("bb_ticket--bb_ticket", t),
          ),
        },
        comments: { data: comments.map((c: any) => ref("bb_comment--bb_comment", c.id)) },
        runs: { data: runs.map((r: any) => ref("bb_run--ticket", r.id)) },
      },
    });
  }
  for (const t of tickets) {
    const parent = read[t.id]?.parent;
    if (parent)
      out.push({
        type: "bb_ticket--bb_ticket",
        id: `parent-${parent.identifier}`,
        attributes: { identifier: parent.identifier, title: parent.title ?? null },
        ...(parent.type
          ? {
              relationships: {
                ticket_type: { data: term("type", parent.type) },
              },
            }
          : {}),
      });
  }
  out.push(...terms.values());
  for (const c of o.runners ?? [
    { id: "c1", label: "studio-mac runner", status: "online", project: "p1", owner: "u-me" },
  ])
    out.push({
      type: "bb_conductor--bb_conductor",
      id: c.id,
      attributes: {
        label: c.label,
        conductor_name: c.name ?? null,
        status: c.status ?? "online",
        node_load_label: c.load ?? null,
        last_seen: c.last_seen ?? iso(Date.now() - 5000),
        lease_expires_at: c.lease ?? iso(Date.now() + 60000),
        workspace_root: c.folder ?? null,
        autostart: c.autostart === undefined ? false : c.autostart,
        assignment: c.assignment ?? null,
        executor: c.executor ?? null,
      },
      relationships: {
        project_id: { data: ref("bb_project--bb_project", c.project ?? "p1") },
        machine: {
          data:
            c.machine || c.machineId
              ? ref("bb_machine--bb_machine", c.machineId ?? `m-${c.id}`)
              : null,
        },
        owner_user_id: { data: c.owner ? ref("user--user", c.owner) : null },
      },
    });
  for (const c of o.runners ?? [])
    if (c.machine)
      out.push({
        type: "bb_machine--bb_machine",
        id: `m-${c.id}`,
        attributes: { label: c.machine },
      });
  for (const m of o.machines ?? [])
    out.push({
      type: "bb_machine--bb_machine",
      id: m.id,
      attributes: {
        name: m.name,
        host_key: m.host_key ?? m.name,
        max_parallel: m.max ?? null,
        tickets_taken: m.taken ?? null,
        ssh_user: m.ssh_user ?? null,
        vpn_opt_in: m.vpn_opt_in ?? null,
        // address: undefined models a server that does not serve the field to this reader
        ...("address" in m && m.address === undefined ? {} : { connection_url: m.address ?? null }),
      },
      relationships: {
        owner_user_id: { data: m.owner ? ref("user--user", m.owner) : null },
      },
    });
  for (const t of o.threads ?? []) {
    out.push({
      type: "bb_thread--bb_thread",
      id: t.id,
      attributes: {
        title: t.title ?? t.id,
        state: t.state,
        created: t.created ?? iso(NOW - 60000),
        changed: t.changed ?? iso(NOW - 60000),
      },
      relationships: {
        project_id: { data: ref("bb_project--bb_project", t.project ?? "p1") },
        conductor_id: { data: t.runner ? ref("bb_conductor--bb_conductor", t.runner) : null },
        owner_user_id: { data: t.owner ? ref("user--user", t.owner) : null },
      },
    });
    for (const r of t.runs ?? [])
      out.push({
        type: "bb_run--thread",
        id: r.id,
        attributes: {
          drupal_internal__id: r.n,
          state: r.state,
          executor: r.executor ?? null,
          runtime: r.runtime ?? null,
          changed: r.changed ?? iso(NOW - 60000),
          worktree_path: r.folder ?? null,
          ...(r.closed === undefined ? {} : { closed: r.closed }),
          ...(r.kept === undefined ? {} : { worktree_kept: r.kept }),
        },
        relationships: { thread_id: { data: ref("bb_thread--bb_thread", t.id) } },
      });
  }
  for (const a of o.activity ?? [])
    out.push({
      type: "bb_activity--bb_activity",
      id: a.id,
      attributes: {
        kind: a.kind,
        previous_state: a.previous_state ?? null,
        new_state: a.new_state ?? null,
        step: a.step ?? null,
        created: a.created,
      },
      relationships: {
        ticket_id: { data: ref("bb_ticket--bb_ticket", a.ticket ?? "u41") },
        actor: { data: null },
      },
    });
  for (const u of o.users ?? [{ id: "u-me", display_name: "Pascal Glass" }])
    out.push({
      type: "user--user",
      id: u.id,
      attributes: { display_name: u.display_name, ...(u.name ? { name: u.name } : {}) },
    });
  return out;
}

/** An answer in plain text. */
export const plainText = (status: number, text = "") => ({
  status,
  ok: status < 400,
  json: async () => JSON.parse(text),
  text: async () => text,
});

/**
 * Serves the project over the fake JSON:API server and answers the CLI's writes.
 * @param extra tool replies for writes (bakers_*), and `jsonapi` overrides for reads
 */
export function backend(extra: Record<string, any> = {}) {
  const { jsonapi, ...tools } = extra;
  cli(tools);
  // hide: resource types the server does not serve; omit: types it leaves out of `included`
  // (Drupal drops includes the reader may not view).
  // logs: by a run's id, what its error log's route answers; 204 without one.
  const { hide = [], omit = [], figures, logs = {}, ...data } = jsonapi ?? {};
  // Built per request, so a test may change the data between requests.
  env.fetch = async (url: string, opts?: any) => {
    const run = /^https:\/\/bakers\.test\/_bakers-api\/run\/([^/]+)\/log\/error_log$/.exec(
      url,
    )?.[1];
    if (run) return logs[run]?.(opts) ?? plainText(204);
    return jsonapiServer(
      resources(data).filter((r) => !hide.includes(r.type)),
      undefined,
      "u-me",
      { omit, figures },
    )(url, opts);
  };
}

const { findNode }: any = await import("../../mods/bakers/core/herdr.js");

const refusing = async () => ({ code: 1, stdout: '{"error":"no"}', stderr: "" });
/** Herdr refuses every layout.set from now on. */
export const refuseLayouts = () => {
  env.herdrApp = refusing;
};

/** Plays the recorded layout commands into env.layout the way Herdr does, forgets every recorded
 *  call and lets a layout.set's answer arrive. */
export async function applies() {
  for (const [c, a] of sent() as [string, any][]) {
    if (c === "layout.set" && env.herdrApp !== refusing) env.layout = structuredClone(a.layout);
    if (c === "layout.show") findNode(env.layout, a.id).hidden = false;
    if (c === "layout.hide") findNode(env.layout, a.id).hidden = true;
    if (c === "layout.select") findNode(env.layout, a.stack).active = a.child;
  }
  env.calls.length = 0;
  await flush(2);
}

export function activeSpace(folder = "/work/acme-shop") {
  env.spaces = [
    {
      id: "s1",
      name: "acme-shop",
      folder,
      active: true,
      tabs: [{ id: "t0", name: "Tickets", index: 1, active: true }],
    },
  ];
  env.files[`${folder}/.bakers/project.config.js`] =
    "export default {\n  schema_version: 1,\n  project: { name: 'acme-shop' },\n};\n";
}

/** A live run terminal, as herdr-core labels the runner's: local `t7` or remote `vps/t7`. */
export const live = (address: string, id = "SHOP-41", extra: any = {}) => ({
  address,
  state: "live",
  labels: { "bakers.ticket": id, "bakers.run": "3" },
  program: { name: "Claude Code" },
  ...extra,
});

/** The open ticket as the window shows it: the middle and the views of its tabs, each mounted.
 *  `copy()` draws the middle and the Properties as one tree. */
export async function ticketWindow(
  id: string | null = "SHOP-41",
  extra: Record<string, unknown> = {},
) {
  activeSpace();
  backend({ bakers_ticket_update: {}, bakers_ticket_classify: {}, ...extra });
  if (id) env.shared["bakers.selected"] = id;
  return mountTicket();
}

/** The same without a backend of its own. */
export async function mountTicket() {
  const Bakers = await load("bakers/main.js");
  const panel = mount(Bakers, { view: "ticket.context" });
  const views: Record<string, any> = {};
  for (const view of ["properties", "comments", "runs", "run"])
    views[`ticket.${view}`] = mount(Bakers, { view: `ticket.${view}` });
  await flush();
  panel.render();
  await flush();
  const side = (view: string) => views[view].render();
  const properties = views["ticket.properties"];
  return {
    panel,
    properties,
    middle: () => panel.render(),
    side,
    copy: () => ({
      inner: { ...panel.inner, doc: panel.inner.doc, saving: properties.inner.saving },
      render: () => {
        const middle = panel.render();
        return {
          kind: middle.kind,
          calls: middle.calls,
          nodes: [...middle.nodes, properties.render()],
        };
      },
    }),
  };
}

/** The panel's ticket child on the selected ticket `id`, loaded. */
export async function ticketPanel(id = "SHOP-41", extra: Record<string, unknown> = {}) {
  activeSpace();
  backend(extra);
  env.shared["bakers.selected"] = id;
  const Bakers = await load("bakers/main.js");
  const copy = mount(Bakers, { view: "ticket.context" });
  await flush();
  copy.render();
  await flush();
  return copy;
}

const projectData: any = await import("../../mods/bakers/project/state.js");
const projectDetails: any = await import("../../mods/bakers/project/detail.js");
const myDot: any = await import("../../mods/bakers/ticket/my-dot.js");
const ticketData: any = await import("../../mods/bakers/ticket/store.js");
const api: any = await import("../../mods/bakers/core/api.js");
const runnerData: any = await import("../../mods/bakers/runner/store.js");
const spaceData: any = await import("../../mods/bakers/runner/operations/space.js");
const machineData: any = await import("../../mods/bakers/machine/state.js");
const machineAdds: any = await import("../../mods/bakers/machine/store.js");
const areasData: any = await import("../../mods/bakers/core/areas.js");
const frontData: any = await import("../../mods/bakers/core/front.js");
const keyboardData: any = await import("../../mods/bakers/core/keyboard.js");
const escapeData: any = await import("../../mods/bakers/core/escape.js");
const leftData: any = await import("../../mods/bakers/core/left.js");
const footData: any = await import("../../mods/bakers/shell/foot.js");
const sideData: any = await import("../../mods/bakers/core/side.js");
const herdrMain = await Bun.file(new URL("./herdr-main.json", import.meta.url)).json();
const watchData: any = await import("../../mods/bakers/ticket/watch.js");
const runState: any = await import("../../mods/bakers/run/state.js");
const runLogs: any = await import("../../mods/bakers/run/store.js");
const threadData: any = await import("../../mods/bakers/thread/store.js");
const threadWatchData: any = await import("../../mods/bakers/thread/watch.js");
const runnerSignal: any = await import("../../mods/bakers/runner/signal.js");
const conversationData: any = await import("../../mods/bakers/thread/operations/conversation.js");
const threadStarts: any = await import("../../mods/bakers/thread/operations/thread.js");
const signalData: any = await import("../../mods/bakers/core/signal.js");
const changesData: any = await import("../../mods/bakers/core/changes.js");
const staleData: any = await import("../../mods/bakers/core/stale.js");

/** Forgets the window's project, store, pending tabs and API session between tests; the layout is the
 *  installed one. */
export function resetMod() {
  api._resetForTests();
  projectData._resetForTests();
  threadStarts._resetForTests();
  projectDetails._resetForTests();
  ticketData._resetForTests();
  myDot._resetForTests();
  runnerData._resetForTests();
  spaceData._resetForTests();
  machineData._resetForTests();
  machineAdds._resetForTests();
  areasData._resetForTests();
  frontData._resetForTests();
  keyboardData._resetForTests();
  escapeData._resetForTests();
  sideData._resetForTests();
  leftData._resetForTests();
  footData._resetForTests();
  env.layout = bakersLayout(herdrMain);
  watchData._resetForTests();
  runState._resetForTests();
  runLogs._resetForTests();
  threadData._resetForTests();
  runnerSignal.forgetWatches();
  threadWatchData._resetForTests();
  conversationData._resetForTests();
  signalData._resetForTests();
  staleData._resetForTests();
  changesData._resetForTests();
}

/** Herdr takes what was sent and the window's ticks run, a few times over.
 *  @param told gets what was notified @returns the terminals that got the keyboard */
export async function settled(told: unknown[] = []) {
  const focused: string[] = [];
  for (let i = 0; i < 4; i++) {
    told.push(...env.calls.filter((c) => c.fn === "notify").map((c) => c.args[0]));
    await applies();
    sideData.syncSide();
    leftData.syncLeft();
    areasData.syncAreas();
    for (const [c, a] of sent() as [string, any][])
      if (c === "pane.focus") focused.push(a.terminal);
  }
  return focused;
}
