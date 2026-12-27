# Project list (HERDRAPP-57)

Status: the requester confirmed the design in the ticket on 2026-12-27. The points it left open are decided
here under the ticket's label `auto`; each is marked **Call**.

## Intent

The mod knows projects only as a filter and as a choice in *New ticket*. A developer with 37 projects has no place
to see them, to open one, or to get from a project to its tickets and runners. Threads (BAKERS-703) will live inside
a project and need that place. Projects are like tickets: a list, and one opens beside it.

## Acceptance criteria

From the ticket's qualification comment `89831d0d-5a93-4073-9ddd-1dd4085b22d5`, shortened; the comment decides.

- **AC1** an own rail entry beside Tickets opens the project list.
- **AC2** it shows every project I can read, grouped by workspace as in the Projects filter.
- **AC3** a row shows name, key, workspace, number of open tickets and of active runs.
- **AC4** search, selection by mouse and keyboard, scrolling to the last of 37 or more; the selected row always visible.
- **AC5** a project opens in the right panel, the list still beside it.
- **AC6** it shows description, repository with default branch, environments, runners with state, open tickets, and says
  so where bakers holds nothing.
- **AC7** a ticket there opens as from the Tickets list; one visible action leads back to the project.
- **AC8** a runner there opens in the existing overlay on that runner.
- **AC9** Show tickets opens the Tickets list with exactly this project chosen, so that I see only its tickets.
- **AC10** the project is read only, with a link to its web page.
- **AC11** a failed read shows its error, never an empty list or a count of 0.
- **AC12** `bun run check` and CI pass; this document names where threads will go; no placeholder in the app.

## Non-goals

Threads; creating, editing, deleting projects; changes to the overlay Manage bakers; popup scrolling (HERDRAPP-56).

## Anti-goals

- A project view that knows tickets, runners or threads. Then every new thing in a project means a rebuild.
- A count of 0 or an empty list where a read failed or has not answered.
- The panel jumping back to a ticket after a project was opened.

## What the server holds

Read in the bakers source at `de1eac01` (branch `next`, 2026-11-11). The contract test proves it on the current server.

| Shown | JSON:API |
|---|---|
| name, key | `bb_project.name`, `.key` |
| description | `bb_project.description`: plain text, at most 280 characters, may be null |
| repository | `bb_project.repository`: `{ url, default_branch, branch_convention }` or null; a null `default_branch` means `main` |
| workspace | `group_id.workspace_id`: `name`, `slug` |
| environments | `bb_environment` with `project_id`: `name`, `tier`, `branch`, `base_url` |
| web page | `<base_url>/<workspace slug>/project/<key in lower case>` |

The server leaves out a field the reader may not see, so a missing `description` or `repository` is "not readable",
not "none". `bb_project` also holds `env_vars`. The mod never keeps or shows them.

## The list

- **Way in:** a rail button below the bakers button (`rail.item` `project`, icon, tooltip "Projects"). It opens the tab
  **Projects**, or selects it when open. The tab is a home tab like Tickets and stands right after it, or first while Tickets is closed.
- **Rows:** grouped under a workspace heading, as in the Projects filter (workspaces by name, "Other" last, projects by
  name). Line 1: name, key. Line 2: workspace, `3 open`, `1 run` / `2 runs`.
- **Keys and mouse, as in Tickets:** Up and Down select, Enter, cmd-Enter or a double click open, a click selects,
  `/` goes to the search field, Esc clears it, R reads again. The search matches name, key and workspace name.
- **Scrolling:** the list scrolls the selected row into view on every change of selection or search, and once the first
  rows arrive. **Call:** moving up onto the first row of a group also shows its heading.
- **Selection:** shared `bakers.project` (a uuid), the one source for list and panel, as `bakers.selected` is for tickets.
  Without one the first row is selected. A search does not change it. Enter on a selection the search hides opens the
  first row shown.

## Counts

**Call:** from the open tickets and their runs in memory, no read per project. `open` counts open tickets, `runs`
counts their runs that are not closed. Tickets not read yet: `…` instead of a number. Read failed: `–`, and the failure
with Retry above the rows. After a failed refresh the last numbers stay, with the failure above.

## The open project

A third bakers view beside the list: **a panel child of its own**, `project`, in Herdr's panel stack.

- Header: name, key, workspace. Buttons: **Show tickets**, **Open on the web**.
- Description, Repository (URL and default branch), Environments (name, tier, branch, base URL; a click opens the URL).
- Runners with their state, then Open tickets in workflow order (identifier, title, state).
- What bakers does not hold reads "None"; what the reader may not see, "Not readable for you". **Call:** environments
  read "None that you can see", since the server only leaves hidden ones out.
- Each part fails alone: the project, its environments, the runners, the tickets. Its error stands in its section, with
  Retry. After a failed refresh the rows read before stay below the error. A read without an answer for 30 s has failed.
  **Call:** runners and machines stay one load, as in `runner/store.js`; a failed machines read therefore shows as an
  error of the runners.
- The project and its environments are read when the panel shows a project it has not read, when one is opened, and on R.
  Not while the panel is hidden or on another child.
- **Open on the web** is disabled with its reason when the address is not known (an old CLI without a token, or a
  workspace the reader cannot see).

## Moving between project and ticket (open point 1)

- **Call: two panel children, not one that switches.** The tab bar gets a **Project** button beside **Ticket**, shown once a
  project is selected. The run area already hides when the panel is not on `ticket`, and the project keeps its place while
  a ticket shows.
- **Way back, call:** the ticket panel shows the ticket's project above its header, `‹ herdr-app`. A click opens that project.
  It stands on every ticket, not only on one opened from a project: a ticket opened from a project always belongs to
  it, so the way back needs no memory and cannot lead to the wrong place.
- A ticket in the project opens as from the Tickets list (`selectTicket`). A runner opens in Manage bakers on that runner.
- **Show tickets** chooses exactly this project, sets the other filters back to their defaults (**call:** else the My runs filter the
  rail sets would hide most of them), empties the Tickets list's search field for the same reason, and opens the Tickets tab. The panel stays on the project.
- **The panel must not jump back.** For two seconds after a ticket is selected, and while a layout tree is being
  written, the run area's code puts the panel on `ticket`. The last child asked for now decides instead.
  **Call:** a write under way cannot be recalled, so the panel may show the ticket for a moment, at most the 3 s such a
  write takes; when it answers, the project is shown again.

## How the modules meet

`project/` imports neither `ticket/` nor `runner/`. They contribute through the registry, as for the overlay:

| Type | Contribution |
|---|---|
| `manage.related` with `of: "projects"` | the lists in an open project. `runner/` adds Runners, `ticket/` adds Open tickets. New optional parts: `order`, `state()`, `open(id)`, `retry` |
| `project.count` (new) | the numbers in a row. `ticket/` adds open tickets and active runs |

`machine-runners`, the one contribution today, uses none of the new parts, so the overlay does not change.

## Where threads will go (open point 2)

A later threads module adds, without a change in `project/`:

- its list of a project's threads: one more `manage.related` with `of: "projects"`, its `order` placing it above the
  tickets;
- an open thread: a panel child of its own (`tabs.panel`), as project and ticket are;
- a number in the row, if wanted: one more `project.count`.

Nothing of this is built now, and nothing in the app hints at it.

## Installing

The new panel child is part of the layout. The installer writes the bakers layout anew on every install, so an update
through the installer brings it. No new default key.

## Left to the builder

Icon drawing, spacing and font sizes, within the look of the Tickets list and the ticket panel.
