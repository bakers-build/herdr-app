# The screens of the app

A copy of the design "herdr-app" in Claude Design, version `1798835991-0017` of 2027-01-01. It is a
template, not code of the app: HERDRAPP-75 built the first copy, HERDRAPP-81 builds what changed since (the 11
windows and `Tokens`). 25 boards, each light and dark.

- `html/<board>.dc.html`: the board with its exact sizes, colors and texts. Opens in a browser.
- `html/canvas.json`: each board's title and size in px.
- `png/<board>.png`: the board in Chrome at that size.

`Main` is the light board of "Ticket, Run"; its dark one is `Dark-SHOP-41-run`. All others pair up as
`Light-<name>` and `Dark-<name>`.

One difference from the original: a stray pencil line on `Light-p1-threads` is removed. Where the ticket and a
board disagree, the ticket decides.
