# One place decides who gets the keyboard (HERDRAPP-73, part 2)

## Why

HERDRAPP-68 came back from review several times with keyboard faults, and each small repair uncovered the next one. The decision is spread
over four files, four flags that must be reset at the right moment, and two clocks. Nothing changes for the user.

## Finding: a simpler design keeps every rule

`owed`, `given`, `typed` and `trees` all answer one question: **who gets the keyboard once no overlay is open?** So they become
one value:

```
next: "object" | "form" | "nobody"   who had it, or is to have it, under an overlay
due:  boolean                        it must be given also without an overlay having closed
over: { id, tab, panes } | null      the tree's own overlay, and what stood when it opened
```

`core/keyboard.js` holds this state and is the only file that writes `bakers.keyboard` and `bakers.focus` and runs `pane.focus`. Its
heart is a pure function: `decide(state, look)` gives the next state and who gets the keyboard now. `look` is one
reading of Herdr. The others report what happened and decide nothing: `core/front.js` (what is shown), `core/areas.js`
(which terminals are on screen), `core/overlays.js` (which overlay closed, and how).

There is one clock for it, the 250 ms tick. The areas' tick no longer gives the keyboard back to
the object. It still tells which terminals are on screen, and an awaited one gets the keyboard in that same call, as today.

The existing tests keep their names and assertions. A test that let `syncAreas` give the keyboard back calls the tick instead.

## The rules

They describe today's code. Where a row and the code, or an existing test, disagree, the code and the test are right and the row is
corrected.

On a tick, the first row that fits:

| Rule | When | Who gets it |
|---|---|---|
| K1 | an overlay of the mod is open | nobody yet; the state waits |
| K2 | the tree's own overlay closed by a key, no terminal is awaited, and no tab, pane or object was opened or chosen since | the tree, whatever is in front |
| K3 | a terminal is awaited (K11), or Herdr's terminals are in front | nobody; nothing stays due |
| K4 | it is due | the form if it had it, else the object |
| K5 | an overlay closed by a key, `next` is not "nobody", and no terminal beside the detail has it | the form if it had it, else the object |
| K6 | anything else, also a press outside that closed the overlay | nobody: it is where it belongs |

"The object" is the tree, or the detail while the sidebar is hidden or narrower than 120 px. A tab that is only gone counts as nothing chosen.

At once, when it happens, also while an overlay is open:

| Rule | What happens | Who gets it |
|---|---|---|
| K7 | an object is shown; the edit form is cancelled, or was sent and still had it | the object |
| K8 | an object is shown for its terminal | nobody; an older wish is dropped, `next` is "nobody" under an overlay |
| K9 | Herdr's terminals are shown | the active tab's pane |
| K10 | the tree is asked for | the tree |
| K11 | a terminal is asked for | that terminal once it is on screen, within 5 s |
| K12 | the terminal that has it is covered: by another terminal, or by none | the other one (K11); without one it is due (K4) |
| K13 | the awaited terminal is refused by Herdr; or the mod starts with an object in front | it is due (K4); a refusal of others changes nothing |
| K14 | the terminal of the sidebar that has it is hidden, by another tab or with the side | the object |
| K15 | with an object in front, the active tab is gone and Herdr gave the keyboard to another pane | the terminal beside the detail that had it, else the object |
| K16 | 600 ms after an overlay opened | the overlay, unless it closed, a tab or pane was opened or chosen since, or (menus and dialogs, not the palette) it was pressed in |
| K17 | a terminal is opened in an overlay of its own | that terminal, at once; the areas do not know it |

## What stays, and why

| Stays | Reason |
|---|---|
| `LAG_MS`, `OWN_MS`, `pressed` in `core/front.js` | they tell what is in front, not who has the keyboard: `layout()` lags, and Herdr reports no press on an agent |
| `PRESS_MS`, `CLOSE_MS` in `core/overlays.js` | Herdr tells a mod nothing of overlays; a press reaches every copy separately |
| 600 ms (K16) | Herdr's own picker does the same: the first focus after a start can miss |
| 5 s for a wish and for a terminal | both are stored, so one from before a restart must not act |

So the flags and the second clock go; the time windows mostly stay.

## The one suspected fault

A tab opened within 600 ms of the filter may lose the keyboard to the late claim. K16 rules that out. A window test tries it on the old code first: the
handoff says whether the fault was real.

## Way out

The rules are written as unit tests before anything is moved. If a rule cannot be kept by `decide`, part 2 ends with that finding in
the handoff, `mods/` stays as it is, and part 1 is delivered.

## Not here

New keys, other behaviour, isolating copies, fewer tests.
