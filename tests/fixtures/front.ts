// What is in front and who then gets the keyboard, put together as the window's tasks do
// (shell/register.js): core/front.js and core/keyboard.js in one object for the tests.
import "../harness";

const front: any = await import("../../mods/bakers/core/front.js");
const keyboard: any = await import("../../mods/bakers/core/keyboard.js");

export const inFront: any = {
  ...front,
  ...keyboard,
  /** The window's tick, four times a second. */
  returnKeyboard: () => keyboard.tick(front.objectInFront()),
  giveBackKeyboard: () => keyboard.giveBack(front.objectInFront()),
  _resetForTests() {
    front._resetForTests();
    keyboard._resetForTests();
  },
};
