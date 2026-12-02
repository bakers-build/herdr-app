// shell/view/contributions: the shell draws what modules contribute by route. Each
// contribution's view is made once from its route, started with init, drawn with render
// (one element or an array of them) and stopped with close.
import { viewOf } from "../../core/router.js";

/**
 * Makes the view a route names and starts it. `ready` is what its init returned. A route
 * that is not registered, or a view whose init throws, gives null, so one wrong name or
 * broken contribution cannot stop the rest of the shell (the runtime owner included).
 * @param {string} route @param {import("gpui-kit").AsyncContext} cx
 * @returns {{ c: any, ready: unknown } | null}
 */
export function launch(route, cx) {
  const C = viewOf(route);
  if (!C) return null;
  try {
    const c = new C({ view: route });
    return { c, ready: c.init?.({ view: route }, cx) };
  } catch {
    return null;
  }
}

/** Redraws once every started view has finished its init. @param {{ ready: unknown }[]} started @param {import("gpui-kit").AsyncContext} cx */
export function settle(started, cx) {
  cx.spawn(async (cx) => {
    await Promise.allSettled(started.map((s) => s.ready));
    cx.notify();
  });
}

/** What a view draws, always as an array; `arg` goes to its render (the host's controls, for one).
 *  @param {any} c @param {import("gpui-kit").Context} cx @param {unknown} [arg] */
export function draw(c, cx, arg) {
  const out = c.render(cx, arg);
  return Array.isArray(out) ? out : [out];
}

/** @param {any[]} views @param {import("gpui-kit").AsyncContext} cx */
export async function stop(views, cx) {
  for (const c of views) await c.close?.(cx);
}
