// form/keys: the same keys for every dialog. None of them writes: Enter takes the default, which keeps
// things as they are, and Esc does the same; only the primary button writes.

/** @param {string} keystroke */
export const closesDialog = (keystroke) => keystroke === "enter" || keystroke === "escape";
