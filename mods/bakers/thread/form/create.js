// thread/form/create: New thread: title, runner, labels and an own worktree. Creating and starting
// are two calls: when only the start is refused the thread stays, so sending again only starts it
// and never creates a second one. The form is built at once, from what is known, so the dialog
// draws it in its first frame (ui/form/dialog.js).
import { classify } from "../../core/errors.js";
import * as commands from "../commands.js";
import { beginThread } from "../operations/thread.js";
import { offeredRunners, ONLY_READS } from "../rules.js";
import { labelsOf, requestThreads } from "../store.js";

const MAX_TITLE = 255;
const WORKTREE = [
  ONLY_READS,
  "An own worktree and an isolating runtime exclude each other: bakers stops such a thread.",
].join(" ");

/** The runner choice, label -> uuid; a label two runners would share gets the uuid's start.
 *  @param {string} project @returns {Map<string, string>} */
function runnerOptions(project) {
  /** @type {Map<string, string>} */
  const out = new Map();
  for (const r of offeredRunners(project)) {
    const base = `${r.label}${r.online ? "" : " (offline)"}`;
    out.set(out.has(base) ? `${base} · ${r.uuid.slice(0, 8)}` : base, r.uuid);
  }
  return out;
}

/** Why no labels are offered; null when they are, or there are none.
 *  @param {{ error: any, loaded: boolean }} l */
function labelsMissing({ error, loaded }) {
  if (loaded) return null;
  const failure = classify(error);
  return failure
    ? `Labels could not be loaded: ${failure.message}. A thread without labels can still be created.`
    : "The labels are still loading. A thread without labels can be created; open this again to choose some.";
}

/** @param {{ project: string }} p */
export function createForm({ project }) {
  const runners = runnerOptions(project);
  const known = labelsOf(project);
  /** @type {string} the created thread's uuid */
  let created;
  return {
    kind: "dialog",
    title: "New thread",
    text: labelsMissing(known),
    fields: [
      { name: "title", type: "input", placeholder: "Title" },
      {
        name: "runner",
        type: "choice",
        label: "Runner",
        options: [...runners.keys()],
        value: [...runners.keys()][0],
      },
      ...(known.labels.length
        ? [
            {
              name: "labels",
              type: "multi",
              label: "Labels",
              options: known.labels,
              // one agent and one runtime
              one: (/** @type {string} */ label) => label.split(":")[0],
            },
          ]
        : []),
      { name: "worktree", type: "checkbox", label: "Own worktree", note: WORKTREE },
    ],
    hint: "Esc cancels",
    keep: "Cancel",
    submit: "Create and start",
    validate: (/** @type {any} */ v) => {
      const length = [...String(v.title).trim()].length;
      if (!length) return { title: "A thread needs a title." };
      if (length > MAX_TITLE)
        return {
          title: `The title has ${length} characters; at most ${MAX_TITLE} are allowed.`,
        };
      if (!runners.has(v.runner)) return { runner: "Choose a runner." };
      return null;
    },
    steps: [
      {
        // No `uses`: whatever is edited after it, a retry never creates a second thread.
        run: async (/** @type {any} */ v) => {
          const made = await commands.create({
            runner: /** @type {string} */ (runners.get(v.runner)),
            title: String(v.title).trim(),
            labels: v.labels ?? [],
            worktree: Boolean(v.worktree),
          });
          created = made.uuid;
          requestThreads(project); // it is listed even when it cannot be started
        },
        done: "Thread created",
        failed: "Not created",
      },
      { run: () => beginThread(created, project), failed: "not started" },
    ],
    after: () => requestThreads(project),
  };
}
