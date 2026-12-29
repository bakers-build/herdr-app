# The user's bakers machines in Herdr on their own (HERDRAPP-52)

Status: the acceptance criteria were approved on 2026-12-27 (qualification version 2, comment
`a13b0b63-fc73-4b6e-b0b7-a2567d7bcfbc`, AC1 to AC14). The design decisions below are the planning run's own. A second reader checked the document as its builder; the answers are in D10, D16, D17 and D19.

**Rewritten on 2026-12-29** by the user's decision (ticket spec `58988088-e964-4f05-aa42-974022a51ae9`, acceptance version 3
`6d1aa002-9c43-4704-9162-2b322b0ea643`): the mod uses what Herdr provides, and AC6 accepts the host key of a first connection. *Entries*,
*Sync* and the reasons below are the new ones; what the first version did instead is in this file's history.

## Intent

A run on another machine is invisible in Herdr until somebody types `hc machine add` for it. bakers
already knows the user's machines and how to reach them over the private network. The mod connects them
itself, says at the ticket why one cannot be reached, and lets the list be narrowed to machines.

## Goals

- *Show agent* works for a run on any machine the user sees, without setup.
- Notice a swapped machine, never touch an entry the user made.
- One answer about a machine everywhere: overlay, ticket and filter read `machine/state.js`.

## Non-goals and anti-goals

- No view or sidebar for machines, no editing in the filter, nothing about starting runners (HERDRAPP-53).
- The mod installs nothing: neither tailscale here nor herdr-core on a machine. It creates and uploads no SSH key.
- Never ask about a host key, never accept a changed one. The mod itself writes no key file; ssh keeps the keys in the user's `known_hosts`.

## What the tools do (read in their source)

herdr-core 0.1.23 (`machines.rs`, `api.rs`, `remote.rs`), Herdr 0.1.21 (`AGENTS.md`), bakers CLI 0.34.1-next.5 (`addon-tailscale`).

- `hc machine add <target>` runs plain `ssh` with `BatchMode=yes` and takes no ssh option, so it cannot accept a new host key.
  `hc machine add --name <n> --via '<command>'` runs `<command> "<line>"` through `sh`: any ssh options are possible.
  The command is stored as the entry's `target` with `via: true`, and `hc machine ls --json` returns it.
- Adding dials first. The core knows every other core by a permanent id and refuses a second entry for one:
  kind `already_added`, "that core is already added as worker" or "... answers as worker's core". Its own core
  is refused with "... is this core", a used name with `name_taken`. Errors are JSON on stderr: `{"error":{kind,message,hint}}`.
- `hc machine ls --json` returns per entry `name, target, via, id, state` and, while down, `why` (ssh's last line). States:
  `connecting`, `connected`, `needs_login`, `needs_update`, `unreachable`. The core dials a lost machine again by itself, at most
  30 s apart (after a refused login up to 10 min).
- `hc machine login <name>` works only in a terminal. `hc machine rm` leaves the terminals there running.
- `tab.new {argv}` runs in the interactive shell, which stays open afterwards.
- `bakers tailscale up` needs `tailscale` on the PATH. With several workspaces that have different login servers it needs `--workspace`.
  A machine joins as `bb-<machine id>`; its address is `ssh://<user>@bb-…`, or an IP with a port when set by hand.
- `tailscale status --json`: `BackendState`, `Self`, and `Peer` with `DNSName`, `TailscaleIPs`, `Online`, `sshHostKeys`. A peer the
  policy does not grant is not listed. `tailscale debug prefs` has `ControlURL`; `bb_workspace.vpn_login_server` is what it should be.

## Decisions

### Entries

- **D1** **The mod's entry** is a `via` entry with this command, quoted for `sh` and for Windows' argument rules alike:

   ```
   ssh -T -a -x -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4
     -o StrictHostKeyChecking=accept-new -o HostKeyAlias=bakers-<machine uuid> [-p <port>] -l <user> <host>
   ```

   It is Herdr's own ssh line plus three things: `accept-new`, for which `hc machine add` has no option; the alias; and `-a -x`, so neither
   the ssh agent nor X11 is forwarded. `HostKeyAlias=bakers-<uuid>` is the mark: an entry is the mod's exactly when it is `via` and holds it, and
   it says which machine it is. So ownership and identity survive a restart, a rename and an unreadable `machine_id` (AC2, AC3).
- **D2** **The address comes from the server and goes into a shell line.** User must match `^[A-Za-z_][\w.-]*$`, host `^[A-Za-z0-9][A-Za-z0-9.-]*$`,
   port 1 to 65535, the uuid a UUID. Anything else is not connected: "Its SSH address is not understood". IPv6 literals fall under this.
- **D3** **Host keys (AC6):** ssh accepts and stores the key of a first connection. What is given up: whoever answers at the address then is trusted.
   An address in the private network is therefore dialled only from inside it (D12). For a direct address the risk stays, also outside it.
- **D4** **A changed key** is refused by ssh. The reason names `ssh-keygen -R bakers-<uuid>`, which forgets the old one; the mod does not run it.
- **D5** **Name:** the machine's name in lower case, other characters as `-`, starting with a letter or digit, 32 at most; `-2`, `-3` … while it is taken or shaped like a terminal id
   (`t14`). A mod entry the user renamed keeps that name. herdr-core also refuses its own name (by default the hostname), which `hc machine ls` does not show: on `name_taken` the next free name is tried, five names at most.
- **D6** **A hand-added entry wins (AC4).** It is the machine when its `machine_id` says so, or when the core refused the mod's entry because that core is already added under this name.
   The latter is remembered by core id (`bakers.machineCores`: `{ [core id]: { uuid, address } }`) and counts while the address is the same. If that entry already belongs to another bakers machine, one is a copy of the other:
   no link, the reason says so. Once a hand-added entry is known to be the machine, the mod's own entry goes. A match by name alone
   does not stop the mod from adding; the core refuses a real duplicate.
- **D7** **An entry of the mod removed by hand comes back** with the next sync: AC1 asks for every machine.
- **D8** **Never this computer:** its `machine_id` is this computer's, or its address is tailscale's `Self`, or the core says "is this core".
- **D9** **herdr-core missing or too old there:** not installed by the mod. The reason names `hc machine add <user>@<host> --install` while there is no
   entry, `hc machine update <name>` with one. The `--via` command never appears in a reason.

### Sync

- **D10** **When (AC5):** a window task `machine.sync` looks every second and syncs after each successful load of the machines (at start, every 60 s, on request). A failed load does not
    move `updated`, so it can remove nothing. A sync also needs a known signed-in user, and a list without any machine counts only when the next load says the same: one odd answer must not cut every connection. Every process call is asynchronous.
- **D11** **Steps:** read this computer's network state and `hc machine ls`; work out the changes with a pure function; remove, then add in parallel. A changed
    address is a removal and an add under the same name, so a name the user gave stays. Right before a removal the list is read again: an entry the user put under that name stays.
- **D12** **An address in the private network is dialled only while this computer is joined:** in a foreign network another computer could answer there. Such an address starts with `bb-`, ends in this computer's own
    domain in that network, or is an IP of tailscale's range (100.64.0.0/10). Any other address is direct and is dialled in every network state: AC1 asks for every machine with an address. Whether a machine is online is Herdr's to find out: ssh's own words are the reason.
- **D13** **Two windows:** the core refuses doubles by itself, and the refusal that names the mod's own entry is no problem. In one window no sync starts while another runs;
    it ends because Herdr stops each `hc` call after 30 s ("… took longer than 30 s and was stopped"; `docs/herdr-reference.md`). When `hc machine ls` fails, *Connect again* shows its error and tries every 5 s. The login servers are read with the machines (`runner/store.js`), whose load has a limit, too.
- **D14** **Another bakers user:** the next good load shows other machines, and the entries follow.

### State and reasons (`machine/state.js`)

- **D15** `matchOf` becomes: `machine_id`, then the mark, then a remembered core, then the unique name. Only the first is *verified*; starting and stopping runners still needs it.
- **D16** A machine with an address but no entry says **"Not connected: <reason>"**, while it is being added "Connecting". Reasons, the first that fits:

    | Cause | Reason |
    |---|---|
    | tailscale not installed | tailscale is not installed. Linux: "Install it: curl -fsSL https://tailscale.com/install.sh \| sh", else "Install it from https://tailscale.com/download" |
    | signed out, stopped | This computer is not in the private network |
    | waits for admission | This computer waits to be admitted to the private network |
    | another login server | This computer is signed in to another network, <url>. Run `tailscale logout` first |
    | tailscale does not answer | tailscale does not answer: <its words> |
    | address not understood | Its SSH address is not understood |
    | signed out, and no workspace names a login server | None of your workspaces has a private network |
    | the core's answer | its message; `needs_login`: "It does not let you in as <user>"; "Host key verification failed": "Its host key changed. If that is right, run: ssh-keygen -R bakers-<uuid>" |

    An entry that is down takes the network's reason if it is the mod's and the network has one, else `why` from `hc machine ls`, else "Herdr cannot reach it".
- **D17** **Network state** is one value for this computer, which can be in one network only: `joined`, `signed-out`, `waiting`, `other`, `none`, `missing` or `unknown`. `Running` counts as joined when `ControlURL` is one of the login
    servers of the user's workspaces, or when there are none or either cannot be read (an address set by hand may be in a network of the user's own). `none` is signed out while no workspace names a login server.
- **D18** **Signing in (AC11):** the action `machine.signin` opens a tab "Private network" running `bakers tailscale up`. With more than one login server it adds `--workspace <uuid>`: the ticket's workspace, in
    the overlay chosen from a menu. For ten minutes after the click tailscale is asked every 3 seconds; once joined, the machines sync at once.

### Surfaces

- **D19** **Ticket (AC7, AC10):** the run's machine is that of the runner the run started on; if that is not readable, `claim_machine` when exactly one machine has that name or `machine_id`. If it is not connected, *Agent and runner* shows
    "Runs on krew-prod, not reachable" and the reason, *Show agent* is off with the same words, and the sign-in button **Join private network** shows for `signed-out` and `other`, unless the machine's address is direct. The run itself is still found by its terminal label, whatever the machine's Herdr name.
    In `other` the command itself refuses and says how to leave the other network; the mod never signs the user out. `none` and `missing` have no button.
    **Signed in as another user:** the address names the machine's *SSH user* (`bakers` unless its owner set one), and terminals belong to a user's own herdr-core. If the machine is connected but its `machine_id` is not readable there and no terminal of the run is found, *Show agent* says
    "Herdr is signed in to <machine> as <user>, not as the user its runs belong to. Its owner can change SSH user in Manage bakers". The mod cannot choose the user: bakers' policy allows only that one.
- **D20** **Machines filter (AC8, AC9):** route `machine.filter`, a popup like Projects: All machines, No machine, then the machines by name. A row shows "Connected · 7/20", "Not reachable · 0/4", "This computer · 3/20",
    "No SSH address"; without a known load only the first part. The choice is `bakers.machines` (machine uuids and `none`). A ticket matches by its runner's machine; with two machines, either. Tickets of a runner or
    machine the user cannot see show only without a choice. Clear, the rail and the status click reset the choice, because their counts do not follow it; Projects keeps its own, as today.
    Until the runners are read, the list says "Loading tickets…". A chosen machine that is gone is dropped after a good load.
- **D21** **Recently closed** is filtered on the server by `conductor_id.machine.id`; with *No machine* also chosen, by an OR group with `conductor_id.id IS NULL`.
    `core/api.js` gets the query part `any` for it. The fallback for older CLIs (`bakers dropsh`) cannot do OR and says so.
- **D22** **Overlay (AC12):** the machine's detail shows the connection, its reason, **Connect again** when it is not connected, and the network state with **Join private network**. Connect again: a hand-added entry opens
    `hc machine login <name>` in a tab; any other machine is removed and added anew by the window task, since herdr-core skips the login for a `--via` entry.

### Refined after the reviews

- **To D8:** "is this core" holds for the address that was asked; a new address is tried.
- **To D9:** herdr-core answers with the kinds `hc_missing` and `incompatible`; `hc machine ls` has only the message "hc is not installed on …".
- **To D15:** the same order decides which of two Herdr machines is the bakers machine; only then does the connected one win.
- **To D16:** the last reason stays while the machine is tried again.
- **To D16, D17:** on macOS without the command `tailscale`, the program inside /Applications/Tailscale.app is asked, with `TAILSCALE_BE_CLI=1`: outside a terminal it may open its window
  instead. When it answers, the machines connect.
- **To D18, D19:** `bakers tailscale up` needs the command itself. In `signed-out` and `other` without it there is no button; the reason says that joining needs the terminal command and that the
  app's settings install it.

## Constraints

- Herdr 0.1.21, herdr-core 0.1.23; no new dependency; no change to CI, permissions or the data model.
- `tests/architecture.test.ts` holds. New shared keys: `bakers.machines`, `bakers.machineCores`, `bakers.networkAskedAt`; identifiers and times only.
- Nothing runs while `checking()` is true.
- Herdr on Windows with its core in WSL is not connected automatically; the reason says so.

## Unverified

The command was tried on 2026-12-29 through herdr-core 0.1.23 with the real ssh against a local sshd: first key, changed key, a lost connection, a used
name, a core added twice and the own core. Not yet seen: a machine reached through Tailscale SSH (check M2 of the ticket's test plan, on the developer's computer).
