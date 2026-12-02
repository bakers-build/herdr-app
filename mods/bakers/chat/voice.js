// chat/voice: dictation into the reply box with the provider chosen in Settings › Voice.
// Wispr Flow: its deep links start and stop hands-free dictation, which types into the focused field.
// Superwhisper: its record link toggles a recording (not tried here: it is not installed).
import { exec } from "herdr";
import { setting } from "../shell/store.js";

/** @type {Record<string, { name: string, start: string, stop: string }>} */
export const PROVIDERS = {
  wispr: {
    name: "Wispr Flow",
    start: "wispr-flow://start-hands-free",
    stop: "wispr-flow://stop-hands-free",
  },
  superwhisper: {
    name: "Superwhisper",
    start: "superwhisper://record",
    stop: "superwhisper://record",
  },
};

export const provider = () => PROVIDERS[setting("voice_provider")] ?? null;

let listening = false;
export const isListening = () => listening;

/**
 * Starts or stops dictation; `focus` puts the keyboard on the reply box first.
 * @param {(() => void) | undefined} [focus]
 */
export async function toggleVoice(focus) {
  const p = provider();
  if (!p) return false;
  if (!listening) focus?.();
  listening = !listening;
  await exec("open", ["-g", listening ? p.start : p.stop]).catch(() => {
    listening = false;
  });
  return true;
}
