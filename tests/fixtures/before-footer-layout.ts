// The bakers layout as the version before the refresh at the foot of the left column (HERDRAPP-83)
// installed it, over both layouts of Herdr in this folder: its own output, kept. What an update has to
// cope with (tests/install.test.ts).
export const beforeFooter: any = {
  id: "root",
  type: "row",
  titlebar: "none",
  traffic_lights: [12, 16],
  background: "canvas",
  terminal_padding: [14, 12],
  divider: { width: 1, color: "border" },
  children: [
    {
      id: "sidebar",
      type: "column",
      size: { px: 280 },
      min: 44,
      max: 480,
      background: "chrome",
      resizable: false,
      children: [
        {
          id: "brand",
          type: "block",
          size: { px: 46 },
          window_drag: true,
          content: { mod: "workspace-chrome" },
        },
        {
          id: "sidebar-lists",
          type: "column",
          children: [
            {
              id: "spaces",
              type: "block",
              size: { weight: 2 },
              min: 90,
              content: { mod: "bakers", props: { view: "ticket.tree" } },
            },
            {
              id: "agents",
              type: "block",
              size: { weight: 1 },
              min: 90,
              content: { mod: "bakers", props: { view: "ticket.active-runs" } },
            },
          ],
        },
        {
          id: "sidebar-footer",
          type: "block",
          size: { px: 69 },
          content: { mod: "workspace-chrome", props: { footer: true } },
        },
      ],
    },
    {
      id: "work",
      type: "column",
      resizable: false,
      children: [
        {
          id: "tabs",
          type: "block",
          size: { px: 40 },
          window_drag: true,
          content: { mod: "bakers", props: { view: "shell.tabs" } },
        },
        {
          id: "work-body",
          type: "row",
          padding: 8,
          gap: 8,
          children: [
            {
              id: "detail-frame",
              type: "column",
              size: { weight: 1 },
              resizable: false,
              children: [
                {
                  id: "detail-head",
                  type: "block",
                  size: { px: 71 },
                  hidden: true,
                  content: { mod: "bakers", props: { view: "shell.head" } },
                },
                {
                  id: "detail-body",
                  type: "row",
                  size: { weight: 1 },
                  divider: { width: 1, color: "border" },
                  children: [
                    {
                      id: "center",
                      type: "stack",
                      size: { weight: 2 },
                      active: "main",
                      children: [
                        {
                          id: "main",
                          type: "block",
                          content: {
                            tab: "active",
                            pane: {
                              gap: 8,
                              radius: 8,
                              background: "background",
                              lone: true,
                              border: { width: 1, color: "border" },
                              focus: { width: 1, color: "accent" },
                              header: {
                                content: { mod: "pane" },
                                height: 30,
                                position: "top",
                                reveal: "always",
                              },
                            },
                          },
                        },
                        {
                          id: "detail-project",
                          type: "column",
                          resizable: false,
                          children: [
                            {
                              id: "project-tabs",
                              type: "block",
                              size: { px: 36 },
                              resizable: false,
                              content: {
                                mod: "bakers",
                                props: { view: "shell.left", kind: "project" },
                              },
                            },
                            {
                              id: "project-body",
                              type: "stack",
                              size: { weight: 1 },
                              active: "thread-stack",
                              children: [
                                {
                                  id: "thread-stack",
                                  type: "stack",
                                  active: "thread-main",
                                  children: [
                                    {
                                      id: "thread-main",
                                      type: "block",
                                      content: { mod: "bakers", props: { view: "thread.main" } },
                                    },
                                  ],
                                },
                                {
                                  id: "project-overview",
                                  type: "block",
                                  content: { mod: "bakers", props: { view: "project.context" } },
                                },
                              ],
                            },
                          ],
                        },
                        {
                          id: "detail-ticket",
                          type: "column",
                          resizable: false,
                          children: [
                            {
                              id: "ticket-tabs",
                              type: "block",
                              size: { px: 36 },
                              resizable: false,
                              content: {
                                mod: "bakers",
                                props: { view: "shell.left", kind: "ticket" },
                              },
                            },
                            {
                              id: "ticket-body",
                              type: "block",
                              size: { weight: 1 },
                              content: { mod: "bakers", props: { view: "ticket.context" } },
                            },
                          ],
                        },
                      ],
                    },
                    {
                      id: "panel",
                      type: "column",
                      hidden: true,
                      size: { px: 368 },
                      min: 280,
                      children: [
                        {
                          id: "side-tabs",
                          type: "block",
                          size: { px: 36 },
                          resizable: false,
                          content: { mod: "bakers", props: { view: "shell.side" } },
                        },
                        {
                          id: "panel-body",
                          type: "stack",
                          active: "files",
                          children: [
                            { id: "files", type: "block", content: { mod: "files" } },
                            { id: "changes", type: "block", content: { mod: "changes" } },
                            {
                              id: "side",
                              type: "block",
                              content: { mod: "bakers", props: { view: "shell.side-body" } },
                            },
                            {
                              id: "run",
                              type: "column",
                              children: [
                                {
                                  id: "run-header",
                                  type: "block",
                                  size: { px: 32 },
                                  resizable: false,
                                  content: { mod: "bakers", props: { view: "ticket.run" } },
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "status-row",
          type: "row",
          size: { px: 28 },
          resizable: false,
          children: [
            {
              id: "status",
              type: "block",
              size: { weight: 1 },
              content: { mod: "workspace-status" },
            },
            {
              id: "bakers-status",
              type: "block",
              size: { px: 320 },
              content: { mod: "bakers", props: { view: "shell.status" } },
            },
          ],
        },
      ],
    },
  ],
};
export const beforeFooter21: any = {
  id: "root",
  type: "row",
  options: {
    pane_gaps: {
      kind: "choice",
      label: "Pane gaps",
      description: "Space between split panes.",
      default: "off",
      choices: [
        { value: "off", label: "Off" },
        { value: "4", label: "4" },
        { value: "8", label: "8" },
        { value: "12", label: "12" },
      ],
      set: {
        "4": {
          sheet: { background: "chrome", corners: null, gap: 4, divider: null },
          main: {
            background: "chrome",
            content: {
              pane: {
                gap: 4,
                border: { width: 1, color: "border" },
                corners: { radii: [11, 11, 11, 11], outside: "chrome" },
              },
            },
          },
          panel: {
            background: "background",
            corners: { radii: [11, 11, 11, 11], outside: "chrome" },
            padding: 0,
          },
        },
        "8": {
          sheet: { background: "chrome", corners: null, gap: 8, divider: null },
          main: {
            background: "chrome",
            content: {
              pane: {
                gap: 8,
                border: { width: 1, color: "border" },
                corners: { radii: [11, 11, 11, 11], outside: "chrome" },
              },
            },
          },
          panel: {
            background: "background",
            corners: { radii: [11, 11, 11, 11], outside: "chrome" },
            padding: 0,
          },
        },
        "12": {
          sheet: { background: "chrome", corners: null, gap: 12, divider: null },
          main: {
            background: "chrome",
            content: {
              pane: {
                gap: 12,
                border: { width: 1, color: "border" },
                corners: { radii: [11, 11, 11, 11], outside: "chrome" },
              },
            },
          },
          panel: {
            background: "background",
            corners: { radii: [11, 11, 11, 11], outside: "chrome" },
            padding: 0,
          },
        },
      },
    },
    sidebar_button: {
      kind: "choice",
      label: "Sidebar button",
      description: "What clicking the sidebar button does.",
      default: "rail",
      choices: [
        { value: "rail", label: "Fold to rail" },
        { value: "hide", label: "Hide" },
      ],
    },
    space_marks: {
      kind: "choice",
      label: "Space marks",
      description: "How spaces are marked in the sidebar.",
      default: "color",
      choices: [
        { value: "color", label: "Color" },
        { value: "letter", label: "Letter" },
      ],
    },
    helpers: {
      kind: "choice",
      label: "Helpers",
      description: "How an agent's helpers start in the agents list. Your own folds are kept.",
      default: "show",
      choices: [
        { value: "show", label: "Show" },
        { value: "folded", label: "Folded" },
      ],
    },
  },
  preview: "mods/sheet-tabs/preview.svg",
  titlebar: "none",
  traffic_lights: [12, 16],
  background: "chrome",
  terminal_padding: [6, 18],
  children: [
    {
      id: "sidebar",
      type: "column",
      size: { px: 280 },
      min: 44,
      max: 480,
      resizable: false,
      children: [
        {
          id: "sidebar-top",
          type: "block",
          size: { px: 46 },
          window_drag: true,
          content: { mod: "sheet-side", props: { part: "top" } },
        },
        {
          id: "sidebar-lists",
          type: "column",
          divider: { width: 1, color: "border", hover: "accent", active: "accent" },
          children: [
            {
              id: "spaces",
              type: "block",
              size: { weight: 2 },
              min: 90,
              content: { mod: "bakers", props: { view: "ticket.tree" } },
            },
            {
              id: "agents",
              type: "block",
              size: { weight: 1 },
              min: 90,
              content: { mod: "bakers", props: { view: "ticket.active-runs" } },
            },
          ],
        },
        {
          id: "sidebar-footer",
          type: "block",
          size: { px: 32 },
          content: { mod: "sheet-side", props: { part: "foot" } },
        },
      ],
    },
    {
      id: "work",
      type: "column",
      resizable: false,
      children: [
        {
          id: "tabs",
          type: "block",
          size: { px: 40 },
          window_drag: true,
          content: { mod: "bakers", props: { view: "shell.tabs" } },
        },
        {
          id: "work-body",
          type: "row",
          resizable: false,
          children: [
            { id: "sheet-left-margin", type: "row", size: { px: 8 }, hidden: true, children: [] },
            {
              id: "sheet",
              type: "row",
              background: "background",
              corners: { radii: [11, 11, 11, 11], outside: "chrome" },
              children: [
                {
                  id: "detail-frame",
                  type: "column",
                  size: { weight: 1 },
                  resizable: false,
                  children: [
                    {
                      id: "detail-head",
                      type: "block",
                      size: { px: 71 },
                      hidden: true,
                      content: { mod: "bakers", props: { view: "shell.head" } },
                    },
                    {
                      id: "detail-body",
                      type: "row",
                      size: { weight: 1 },
                      divider: { width: 1, color: "border" },
                      children: [
                        {
                          id: "center",
                          type: "stack",
                          size: { weight: 2 },
                          active: "main",
                          children: [
                            {
                              id: "main",
                              type: "block",
                              background: "border",
                              content: {
                                tab: "active",
                                pane: {
                                  gap: 1,
                                  background: "background",
                                  border: { width: 1, color: "background" },
                                  focus: { width: 1, color: "accent" },
                                  focus_lone: false,
                                  veil: 0.15,
                                  lone: true,
                                  header: {
                                    content: { mod: "sheet-pane" },
                                    program_background: true,
                                    height: 32,
                                  },
                                  radius: 8,
                                },
                              },
                            },
                            {
                              id: "detail-project",
                              type: "column",
                              resizable: false,
                              children: [
                                {
                                  id: "project-tabs",
                                  type: "block",
                                  size: { px: 36 },
                                  resizable: false,
                                  content: {
                                    mod: "bakers",
                                    props: { view: "shell.left", kind: "project" },
                                  },
                                },
                                {
                                  id: "project-body",
                                  type: "stack",
                                  size: { weight: 1 },
                                  active: "thread-stack",
                                  children: [
                                    {
                                      id: "thread-stack",
                                      type: "stack",
                                      active: "thread-main",
                                      children: [
                                        {
                                          id: "thread-main",
                                          type: "block",
                                          content: {
                                            mod: "bakers",
                                            props: { view: "thread.main" },
                                          },
                                        },
                                      ],
                                    },
                                    {
                                      id: "project-overview",
                                      type: "block",
                                      content: {
                                        mod: "bakers",
                                        props: { view: "project.context" },
                                      },
                                    },
                                  ],
                                },
                              ],
                            },
                            {
                              id: "detail-ticket",
                              type: "column",
                              resizable: false,
                              children: [
                                {
                                  id: "ticket-tabs",
                                  type: "block",
                                  size: { px: 36 },
                                  resizable: false,
                                  content: {
                                    mod: "bakers",
                                    props: { view: "shell.left", kind: "ticket" },
                                  },
                                },
                                {
                                  id: "ticket-body",
                                  type: "block",
                                  size: { weight: 1 },
                                  content: { mod: "bakers", props: { view: "ticket.context" } },
                                },
                              ],
                            },
                          ],
                        },
                        {
                          id: "panel",
                          type: "column",
                          hidden: true,
                          size: { px: 368 },
                          min: 280,
                          children: [
                            {
                              id: "side-tabs",
                              type: "block",
                              size: { px: 36 },
                              resizable: false,
                              content: { mod: "bakers", props: { view: "shell.side" } },
                            },
                            {
                              id: "panel-body",
                              type: "stack",
                              active: "files",
                              children: [
                                {
                                  id: "files",
                                  type: "block",
                                  content: { mod: "files", props: { bare: true } },
                                },
                                {
                                  id: "changes",
                                  type: "block",
                                  content: { mod: "changes", props: { bare: true } },
                                },
                                {
                                  id: "side",
                                  type: "block",
                                  content: { mod: "bakers", props: { view: "shell.side-body" } },
                                },
                                {
                                  id: "run",
                                  type: "column",
                                  children: [
                                    {
                                      id: "run-header",
                                      type: "block",
                                      size: { px: 32 },
                                      resizable: false,
                                      content: { mod: "bakers", props: { view: "ticket.run" } },
                                    },
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
              divider: { width: 1, color: "border" },
            },
            { id: "sheet-right-margin", type: "row", size: { px: 8 }, children: [] },
          ],
        },
        {
          id: "status-row",
          type: "row",
          size: { px: 28 },
          resizable: false,
          children: [
            {
              id: "bakers-status",
              type: "block",
              size: { weight: 1 },
              content: { mod: "bakers", props: { view: "shell.status" } },
            },
          ],
        },
      ],
    },
  ],
};
