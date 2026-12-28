// ui/open-url: opens a web link with the system's opener; Herdr has no URL command.
import { exec, window } from "herdr";

/** Whether openUrl opens this address: an http or https link. @param {unknown} url */
export const canOpen = (url) => /^https?:\/\/[^\s]+$/i.test(String(url ?? ""));

/** Opens an http or https link; any other scheme, such as file: or a script, opens nothing. On
 *  Windows the link goes to the URL handler directly, since cmd would read & in it as a command
 *  separator. @param {string} url */
export function openUrl(url) {
  if (!canOpen(url)) return;
  const platform = window()?.platform;
  if (platform === "macos") exec("open", [url]);
  else if (platform === "windows") exec("rundll32", ["url.dll,FileProtocolHandler", url]);
  else exec("xdg-open", [url]);
}
