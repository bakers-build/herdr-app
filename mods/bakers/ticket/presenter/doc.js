// ticket/presenter/doc: what the ticket page summarizes from bakers' own comments: the latest `summary`
// (### 🎯 Outcome … ### ➡️ Next action) and the `qualification` (### Outcome, ### Acceptance with
// "- **AC-1** …" lines, ### Out of scope).

/** A Markdown text's ##-#### sections, keyed by the heading in lower case without its leading emoji. */
/**
 * @param {unknown} md
 * @returns {Record<string, string>}
 */
export function mdSections(md) {
  /** @type {Record<string, string>} */
  const out = {};
  /** @type {string | null} */
  let key = null;
  for (const line of String(md ?? "").split("\n")) {
    const h = /^#{2,4}\s+(.*)$/.exec(line);
    if (h) {
      key = h[1]
        .replace(/^[^A-Za-z]+/, "")
        .trim()
        .toLowerCase();
      out[key] = "";
      continue;
    }
    if (key) out[key] += `${line}\n`;
  }
  for (const k of Object.keys(out)) out[k] = out[k].trim();
  return out;
}

/** The acceptance criteria: [{ id: "AC-1", text }], from the "Acceptance" section's "- **AC-n** …" lines. */
/** @param {unknown} md */
export function acsOf(md) {
  /** @type {{ id: string, text: string }[]} */
  const out = [];
  for (const line of (mdSections(md).acceptance ?? "").split("\n")) {
    const m = /^\s*[-*]\s+\*\*(AC[-\s]?\d+)\*\*\s*[:.\-–]?\s*(.*)$/.exec(line);
    if (m) out.push({ id: m[1].replace(/\s/, "-"), text: m[2].trim() });
    else if (out.length && /^\s{2,}\S/.test(line))
      /** @type {{ text: string }} */ (out.at(-1)).text += ` ${line.trim()}`;
  }
  return out;
}

/** One line for a criterion: the wish of an "As …, I want …, so that …" story, else the text; no markup. */
/** @param {unknown} text */
export function acShort(text) {
  const plain = String(text ?? "").replace(/[`*]/g, "");
  const m = /\bI want (?:to )?(.+?)(?:,?\s+so that\b|$)/i.exec(plain);
  const s = (m ? m[1] : plain)
    .trim()
    .replace(/^it\s+/i, "")
    .replace(/[.,;:]+$/, "");
  // A plain word gets a capital; code at the start (provision_exec(…), a path) stays as written.
  const line = /^[a-z]+(\s|$)/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  return line.length > 110 ? `${line.slice(0, 107)}…` : line;
}
