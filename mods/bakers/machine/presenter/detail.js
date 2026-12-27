// machine/presenter/detail: a machine in words, and its typed fields read back as values.

/** Runs it has now, of those it takes: "7 of 20"; null when the server does not tell.
 *  @param {import("../model.js").Machine} m */
export function loadText(m) {
  if (m.taken === null) return null;
  return m.max === null ? `${m.taken}` : `${m.taken} of ${m.max}`;
}

/** @param {string} text @returns {{ value: number } | { error: string }} */
export function readMax(text) {
  const s = text.trim();
  return /^[1-9]\d*$/.test(s) ? { value: Number(s) } : { error: "Enter a whole number from 1." };
}

/** Any text but none: the server refuses what it does not take. @param {string} what
 *  @returns {(text: string) => { value: string } | { error: string }} */
const required = (what) => (text) => {
  const s = text.trim();
  return s ? { value: s } : { error: `Enter a ${what}.` };
};
export const readName = required("name");
export const readUser = required("user name");
