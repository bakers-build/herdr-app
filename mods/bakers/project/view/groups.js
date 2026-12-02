// project/view/groups: the sidebar's Projects list (a side.section): every open ticket on my conductors, grouped
// by project, each project folded unless its id is in bakers.side.open.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { shared, setShared } from "herdr";
import { tokens } from "../../ui/theme.js";
import { bakery } from "../../ticket/store.js";
import { light, why, runLine } from "../../ticket/presenter/bakery.js";
import { KEY_DETAIL, openDetail } from "../../ticket/state.js";
import { lightMark, outline } from "../../ui/components/marks.js";
import { monogram } from "../../shell/presenter/side.js";

const KEY_OPEN_PROJECTS = "bakers.side.open"; // project ids unfolded in the Projects list (default: folded)

export class GroupsView {
  // Projects -> every open ticket on my conductors, in Flockbook's workspace style: one row per project
  // (a status mark per ticket with a run or a wait, the ticket count), its tickets folded under it, two
  // lines each: title and light, then the identifier with the Ticket and Run buttons.
  /** @param {import("../../ui/theme.js").Theme} t @param {(e: unknown, cx: import("gpui-kit").Context) => void} stop */
  projects(t, stop) {
    const all = bakery.rows({ project: null });
    /** @type {Map<string | null, { id: string | null, name: string, rows: import("../../ticket/model.js").BakeryRow[] }>} */
    const by = new Map();
    for (const r of all) {
      const g = by.get(r.project.id) ?? { id: r.project.id, name: r.project.name, rows: [] };
      g.rows.push(r);
      by.set(r.project.id, g);
    }
    const open = new Set(/** @type {(string | null)[]} */ (shared(KEY_OPEN_PROJECTS) ?? []));
    const d = /** @type {import("../../ticket/model.js").Detail | null | undefined} */ (
      shared(KEY_DETAIL)
    );
    const groups = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (!groups.length)
      return [
        div()
          .px(10)
          .py(6)
          .text_size(12)
          .text_color(t.dim)
          .child(bakery.data() ? "No open tickets on your conductors." : "Loading tickets…"),
      ];
    return groups.flatMap((g, gi) => {
      const isOpen = open.has(g.id);
      const live = g.rows.filter((r) => r.run || r.terminal || r.cli || why(r));
      const marks = live.length <= 5 ? live : live.slice(0, 3);
      // Selected looks: the shown ticket's row, and its project's head only while folded (the row is hidden then).
      // Unfolded heads are not selected (they once took the selected background and lit up every open project).
      const holds = !isOpen && g.rows.some((r) => r.identifier === d?.identifier);
      const head = h_flex()
        .id(`proj-${g.id}`)
        .h(36)
        .px(10)
        .gap(10)
        .items_center()
        .rounded(8)
        .when(gi > 0, (el) => el.mt(6))
        .bg(holds ? t.selected : t.chrome)
        .hover((s) => s.bg(holds ? t.selected : t.hover))
        .on_mouse_down("left", stop)
        .on_click((_e, cx) => {
          const o = new Set(/** @type {(string | null)[]} */ (shared(KEY_OPEN_PROJECTS) ?? []));
          if (o.has(g.id)) o.delete(g.id);
          else o.add(g.id);
          setShared(KEY_OPEN_PROJECTS, [...o]);
          cx.notify();
        })
        .child(
          div()
            .size(22)
            .flex_none()
            .rounded(6)
            .flex()
            .items_center()
            .justify_center()
            .text_size(10.5)
            .font_semibold()
            .bg(t.raised)
            .border(1)
            .border_color(t.border)
            .text_color(t.muted)
            .child(monogram(g.name)),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(13)
            .text_color(isOpen ? t.foreground : t.muted)
            .child(g.name),
        )
        .child(
          h_flex()
            .gap(4)
            .items_center()
            .flex_none()
            .children(marks.map((r) => lightMark(light(r), t)))
            .when(live.length > 5, (el) =>
              el.child(
                div()
                  .text_size(11)
                  .text_color(t.muted)
                  .child(`+${live.length - 3}`),
              ),
            )
            .child(div().pl(2).text_size(11).text_color(t.dim).child(String(g.rows.length))),
        );
      /** @param {import("../../ticket/model.js").BakeryRow} r */
      const ticket = (r) => {
        const sel = d?.identifier === r.identifier;
        return v_flex()
          .id(`tk-${r.identifier}`)
          .pl(42)
          .pr(8)
          .py(5)
          .gap(3)
          .rounded(8)
          .when(sel, (el) => el.bg(t.selected))
          .hover((s) => s.bg(sel ? t.selected : t.hover))
          .on_mouse_down("left", stop)
          .tooltip(
            `${r.identifier} · ${r.title}\n${why(r) ?? runLine(r)}${r.labels.length ? `\n${r.labels.join(", ")}` : ""}`,
          )
          .on_click(() => openDetail(r, "ticket"))
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_size(12.5)
                  .text_color(sel || why(r) ? t.foreground : t.muted)
                  .child(r.title),
              )
              .child(lightMark(light(r), t)),
          )
          .child(
            h_flex()
              .gap(5)
              .items_center()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .font_family("Menlo")
                  .text_size(10.5)
                  .text_color(t.dim)
                  .child(r.identifier),
              )
              .child(
                outline(`tkb-${r.identifier}`, "Ticket", t, () => openDetail(r, "ticket"), {
                  on:
                    sel &&
                    /** @type {import("../../ticket/model.js").Detail} */ (d).tab === "ticket",
                }),
              )
              .child(
                outline(`rnb-${r.identifier}`, "Run", t, () => openDetail(r, "run"), {
                  on:
                    sel && /** @type {import("../../ticket/model.js").Detail} */ (d).tab === "run",
                  off: !(r.run || r.terminal || r.cli),
                }),
              ),
          );
      };
      return [head, ...(isOpen ? g.rows.map(ticket) : [])];
    });
  }

  /** @param {import("gpui-kit").Context} _cx */
  render(_cx) {
    const t = tokens();
    /** @param {unknown} _e @param {import("gpui-kit").Context} cx */
    const stop = (_e, cx) => cx.stop_propagation();
    // side.js's Projects heading and list, as legacy drew them under the Spaces.
    return [
      h_flex()
        .mt(20)
        .mb(6)
        .px(10)
        .items_center()
        .child(
          div().flex_1().text_size(11.5).font_semibold().text_color(t.muted).child("Projects"),
        ),
      v_flex()
        .id("projects")
        .flex_1()
        .min_h(0)
        .gap(2)
        .overflow_y_scrollbar()
        .children(this.projects(t, stop)),
    ];
  }
}
