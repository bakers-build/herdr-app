# Machine Connections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Superseded in part (2026-12-29):** Tasks 1 to 4 describe the first version. The machine connections were rewritten to use what Herdr
> provides; the [design](../specs/2026-12-27-machine-connections-design.md) has the decisions that hold. Tasks 5 to 9 stand.

**Goal:** Herdr connects the user's bakers machines on its own, says at the ticket why one is not reachable, and filters the Tickets list by machine (HERDRAPP-52, AC1 to AC14).

**Architecture:** Small files in `machine/`: pure ones for the address (`address.js`), the private network (`network.js`) and the changes to make (`plan.js`), one for the `hc machine` calls (`entries.js`), and `sync.js`,
which a window task runs after every good load. `machine/state.js` stays the one answer; overlay, ticket and filter only read it and perform actions.

**Tech Stack:** Herdr mod JavaScript (ES modules, JSDoc types), `hc machine`, `ssh`, `tailscale`, `bun test` with `tests/harness.ts`.

**Spec:** `docs/superpowers/specs/2026-12-27-machine-connections-design.md` (decisions are cited as D1 to D22)

## Global Constraints

- Herdr 0.1.21, herdr-core 0.1.23; no new dependency; `bun run check` passes after every task.
- An entry is the mod's only when it is `via` and holds `HostKeyAlias=bakers-<uuid>`. Never `rm`, `rename` or replace any other.
- No connection without `StrictHostKeyChecking=yes` and the mod's own known-hosts file. Never pass `--install`, run `ssh-keygen` or write under `~/.ssh`.
- Server text reaches a shell line only through `parseAddress` (D2).
- `ticket/` and `runner/` reach `machine/` only through `model.js`, `state.js`, `presenter/` and actions; imports point `ticket/` to `runner/` to `machine/`.
- Always "runner" in texts, never "conductor". Reasons are worded as in D16.
- New shared keys: `bakers.machines`, `bakers.machineCores`, `bakers.machineSync`, `bakers.networkAskedAt`.

## Review Focus

1. A server address with shell characters (`ssh://a;rm@x`, `ssh://-oProxyCommand=x`): never reaches `hc` (Task 1).
2. A good load that answers with no machines, once, or while nobody is known to be signed in: no entry is removed (Task 4).
3. A new address that does not answer: the working entry stays (Task 4).
4. The user renamed the mod's entry, or added one by hand that contains `ssh -o`: the first stays the mod's, the second is never touched (Tasks 1 and 3).
5. Two machines `keytec-prod`: two entries, `keytec-prod` and `keytec-prod-2`, each tied to its own machine (Tasks 1 and 3).

---

### Task 1: Address, mark and name (pure)

**Files:** Create `mods/bakers/machine/address.js`. Test `tests/machine/address.test.ts`.

**Interfaces, produced:**
- `parseAddress(url: string | null | undefined): { user: string, host: string, port: number | null } | null`
- `viaLine(uuid: string, address: { user, host, port }, knownHosts: string): string`
- `ownerUuid(entry: { via?: boolean, target?: string }): string | null` (lower case uuid of a mod entry, else null)
- `herdrName(name: string, taken: (n: string) => boolean): string`

- [ ] **Step 1: Failing tests**

```ts
const U = "0b7c1f0e-1111-4222-8333-444455556666";
test("the server's address is taken apart", () => {
  expect(parseAddress("ssh://cw@bb-cw-framework")).toEqual({ user: "cw", host: "bb-cw-framework", port: null });
  expect(parseAddress("ssh://cw@100.64.0.3:2222/")).toEqual({ user: "cw", host: "100.64.0.3", port: 2222 });
});
test.each(["ssh://a;rm@x", "ssh://a%3Brm@x", "ssh://-oProxyCommand=x@h", "ssh://cw@-h", "ssh://cw@h$(id)", "ssh://h",
  "ssh://cw@h:0", "ssh://cw@h:70000", "ssh://cw@[::1]", "ssh://cw@%zz", "https://x", "", null, undefined])("%p is refused", (v) =>
  expect(parseAddress(v as any)).toBeNull());
test("the line checks the host key against the mod's own file, under the machine's alias", () => {
  const line = viaLine(U, { user: "cw", host: "bb-x", port: 2222 }, "/Users/c w/herdr/bakers-known-hosts");
  expect(line).toBe('ssh -T -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 ' +
    '-o ControlMaster=no -o ControlPath=none -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o GlobalKnownHostsFile=/dev/null ' +
    `-o "UserKnownHostsFile=\\"/Users/c w/herdr/bakers-known-hosts\\"" -o HostKeyAlias=bakers-${U} -p 2222 -l cw bb-x`);
  expect(ownerUuid({ via: true, target: line })).toBe(U);
});
test("a hand-added entry has no owner", () => {
  expect(ownerUuid({ via: true, target: "ssh -o ProxyJump=b cw@x" })).toBeNull();
  expect(ownerUuid({ via: false, target: `HostKeyAlias=bakers-${U}` })).toBeNull();
});
test("names are valid and unique in Herdr", () => {
  const none = () => false;
  expect(herdrName("CW Framework", none)).toBe("cw-framework");
  expect(herdrName("t14", none)).toBe("t14-2");
  expect(herdrName("keytec-prod", (n) => n === "keytec-prod")).toBe("keytec-prod-2");
  expect(herdrName("ü", none)).toBe("machine");
  expect(herdrName("a".repeat(40), (n) => n === "a".repeat(32))).toBe(`${"a".repeat(30)}-2`);
});
```

- [ ] **Step 2:** `bun test tests/machine/address.test.ts` fails: module not found.
- [ ] **Step 3: Implement** the four functions per D1, D2, D5. Id-shaped is `/^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/`. Path: backslashes become `/`; the inner quotes stand only when it holds a space;
  a path with `"`, `$`, a backtick or a line break throws `Error("The Herdr folder's path cannot be used in a command")`.
- [ ] **Step 4:** the tests pass. **Step 5:** commit `feat(machine): read a machine's address and build its checked ssh line`.

### Task 2: The private network

**Files:** Create `mods/bakers/machine/network.js`. Modify `mods/bakers/machine/repository.js`. Test `tests/machine/network.test.ts`, `tests/contract/api.contract.test.ts`.

**Interfaces, produced:**
- `Network = { state: "joined" | "signed-out" | "waiting" | "other" | "none" | "missing" | "unknown", reason: string | null, login: string | null, self: Peer | null, peers: Peer[] }`,
  `Peer = { names: string[], ips: string[], online: boolean, keys: string[] }` (`names`: first label and full `DNSName`, lower case, no final dot)
- `networkOf(status: any, prefs: any, logins: string[] | null): Network`, pure; `logins` null: not readable
- `readNetwork(logins: string[] | null): Promise<Network>`: `exec("tailscale", ["status", "--json"])` and `["debug", "prefs"]`, 5 s each
- `peerOf(network, host: string): Peer | null`; `isSelf(network, host): boolean`
- `mergeKeys(known: string[], reported: string[]): string[] | "changed"` (D4: none known gives the reported; none shared gives `"changed"`)
- `knownHosts(text: string | null): Map<string, string[]>` and `knownHostsText(map): string`, one line `bakers-<uuid> <type> <key>` per key, sorted
- `listLogins(): Promise<{ uuid: string, name: string, login: string }[]>` in `repository.js`: `bb_workspace`, `vpn_login_server` set

- [ ] **Step 1: Failing tests.** Fixture `status()`: `BackendState: "Running"`, `Self.DNSName "bb-cw-macbook.net.example."`, a peer `HostName "bb-x"`, `DNSName "bb-x-1.net.example."`, `TailscaleIPs ["100.64.0.3"]`, `Online: true`,
  `sshHostKeys ["ssh-ed25519 AAAA1"]`. Assert: `peerOf` finds it by `bb-x-1`, `BB-X-1.net.example` and `100.64.0.3`, and gives null for `bb-x` (its `HostName`); `Running` with `ControlURL "https://vpn.a/"` is `joined` for logins
  `["https://vpn.a"]`, `[]` and with `prefs: null`, and `other` for `["https://vpn.b"]` with the reason of D16; `NeedsLogin` and `Stopped` are `signed-out`, but `none` for logins `[]`; `NeedsMachineAuth` is `waiting`; `exec` rejecting or exit 127 is `missing` with the Linux or the download text by
  `window().platform`; exit 1 with stderr "failed to connect to local tailscaled" is `unknown` with "tailscale does not answer: failed to connect to local tailscaled"; `mergeKeys(["a"],["b"])` is `"changed"`, `(["a"],["a","b"])` is `["a","b"]`, `(["a"],[])` is `["a"]`; the
  known-hosts text read back is equal, and lines that are not the mod's are dropped. Contract: `listLogins()` answers an array on the real server.
- [ ] **Step 2:** they fail. **Step 3:** implement. A key counts only when it matches `/^[a-z0-9@.-]+ [A-Za-z0-9+/=]+$/`. **Step 4:** they pass.
- [ ] **Step 5:** commit `feat(machine): read the private network and its host keys`.

### Task 3: Entries and the changes to make

**Files:** Create `mods/bakers/machine/entries.js`, `mods/bakers/machine/plan.js`. Test `tests/machine/entries.test.ts`, `tests/machine/plan.test.ts`.

**Interfaces, produced:**
- `Entry = { name, target, via, id, state, why: string | null }`
- `listEntries(): Promise<Entry[]>` (throws on failure); `removeEntry(name)`, `renameEntry(name, to)`: `Promise<void>`
- `addEntry(name, via): Promise<{ ok: true } | { ok: false, kind: string, message: string, as: string | null }>`; `as` is the entry named in `/already added as (\S+)$/` or `/answers as (\S+)'s core/`
- `changes(input): { remove: string[], add: Machine[], replace: { entry: Entry, machine: Machine }[], problems: Map<string, string> }`, pure, with
  `input = { machines, entries, ids, cores, network, known: Map<string, string[]>, knownHosts: string }`; `problems`: machine uuid to its reason (D16)

- [ ] **Step 1: Failing tests.** `entries`: `env.hc` answers `{"error":{"kind":"already_added","message":"that core is already added as worker","hint":""}}` on stderr with code 1: `as` is `"worker"`; same for "ssh -T … answers as worker's core: it looks like a copy of worker";
  stderr that is no JSON gives `kind: "failed"` and that text; `listEntries` throws when the code is not 0. `plan`, one test each:
  - a machine with an address and an online peer with keys: in `add`; with no address: in neither `add` nor `problems`
  - this computer by `ids[""]`, and by `isSelf`: nowhere (AC1)
  - a mod entry whose machine is gone: in `remove`; a hand-added one of the same name: untouched (AC2, AC3)
  - a mod entry whose `target` differs from the line wanted now: in `replace`; one that is equal but renamed by the user: nothing
  - `ids.worker` is `cw-framework` with a hand-added `worker`: not in `add`; an own entry of that machine besides: in `remove` (AC4)
  - `cores` names `worker`'s core for the machine at this address: not in `add`; at an older address: in `add`
  - a machine that has lost its address in bakers: its mod entry is in `remove`
  - each network cause of D16 gives its reason and no `add`; an entry that exists already is not removed because of one
  - keys changed: its reason, no `add`, no `replace`
- [ ] **Step 2:** they fail. **Step 3:** implement; `addEntry` calls `hc(["machine", "add", "--name", name, "--via", via, "--json"])`. **Step 4:** they pass.
- [ ] **Step 5:** commit `feat(machine): work out which machine entries to change`.

### Task 4: The sync

**Files:** Create `mods/bakers/machine/sync.js`. Modify `mods/bakers/machine/state.js` (`known` gains `entries: Entry[]`, `network: Network | null`, `logins`, `problems: Map`, `adding: Set<string>`), `mods/bakers/machine/commands.js`, `mods/bakers/machine/register.js`.
Test `tests/machine/sync.test.ts`; extend `tests/machine/state.test.ts` and `tests/harness.ts` (`checking`, `settings().wsl`, `writeTextFile` with its expected text, where missing).

**Interfaces, produced:**
- `sync(): Promise<void>`, one pass; `tick(now?: number): Promise<void>`, the window task `machine.sync` (every 1000 ms)
- `connectAgain(uuid: string): Promise<void>` as the action `machine.connect`; `signIn(workspace: string | null)` as the action `machine.signin`
- `signInArgs(logins, workspace: string | null): string[]` in `commands.js`: `["bakers", "tailscale", "up"]`, plus `--workspace <uuid>` when there is more than one distinct login server and that workspace has one
- `getMachines()` as before plus `network` and `logins`; `connectionTo(uuid)` keeps its shape and its states

- [ ] **Step 1: Failing tests.** An `hcWorld()` in the test file holds entries and answers `machine ls|add|rm|rename`. Assert:
  - after a good load one `machine add` runs with the line of Task 1, and `env.files["<app home>/bakers-known-hosts"]` was written before it
  - a second `sync()` without a change makes no `add`, `rm` or `rename`; no `hc` arguments ever hold `--install`
  - `getMachines().error` set and `updated` unchanged: `tick()` makes no `hc` change; `machines: []` with `me: null`, or in one load only: none either; in two loads running with a known user the entries go
  - `already_added` as `worker`: `bakers.machineCores` holds worker's core id with uuid and address, `connectionTo` gives herdr `worker`, and the next `sync()` adds nothing. If `worker` is another machine by `machine_id`: no link, the reason is the core's message
  - "is this core": no problem, no further try while Herdr runs; `name_taken`: the next suffix, at most 5 tries
  - replace, new address answers: `add` under a free name, `rm` of the old, `rename` to the old name, in this order; new address silent: no `rm`, and its reason is kept; `already_added` as the old entry: `rm`, then `add` with the old name
  - a removed name leaves `bakers.machineIds`
  - a lease of another window younger than 90 s: no change, but entries and network are still read; one older: it goes on; the lease is gone after an error, too
  - a slow `add` (unresolved) does not stop another machine's; no second `sync()` starts meanwhile
  - `checking()` true, and Windows with `settings().wsl`: no `hc machine add`
  - after `signIn()` tailscale is asked every 3 s, for at most 10 min; when it turns to `joined`, a sync follows at once
  - state: an entry with the mark and no readable `machine_id` is matched, `verified: false`, text "Connected"; a down entry's text ends with its `why`; `problems` give `state: "not-set-up"` and "Not connected: <reason>"; while adding, "Connecting"
  - `connectAgain` with a hand-added entry: `run("tab.new", { name: "Connect worker", argv: ["hc", "machine", "login", "worker"] })`; with the mod's and changed keys: the reported keys are written, then a probe `add`; only `already_added` leads to `rm` and `add`
- [ ] **Step 2:** they fail. **Step 3:** implement per D10 to D18. `entries` are also read again when `machines()` changed, and every 10 s while one is not ready, so `why` stays true. Every change of `known` moves `bakers.runnersAt`, as in `runner/store.js`.
- [ ] **Step 4:** they and the existing `tests/machine` and `tests/runner` pass. **Step 5:** commit `feat(machine): connect the user's machines in the background`.

### Task 5: Overlay

**Files:** Modify `mods/bakers/machine/view/detail.js`, `mods/bakers/machine/presenter/detail.js`. Test `tests/machine/detail.test.ts`.

**Interfaces, produced:** `networkLine(): { text: string, reason: string | null, join: boolean }` in `presenter/network.js`. `join` is true for `signed-out` and `other`. Text for `joined`: "In the private network", else the reason.

- [ ] **Step 1: Failing tests:** a machine not connected shows `machine-connect` ("Connect again"), which performs `["machine.connect", uuid]`; a connected one and this computer do not. `field-network` shows the network text; `network-join` ("Join private network") performs
  `["machine.signin", null]`, with two login servers it opens a menu of the workspaces' names, each performing `["machine.signin", <workspace uuid>]`; `missing` shows the install text and no button.
- [ ] **Step 2:** they fail. **Step 3:** implement with `Fields` and `button`. **Step 4:** they pass. **Step 5:** commit `feat(machine): connect again and join the network from Manage bakers`.

### Task 6: The run's machine at the ticket

**Files:** Create `mods/bakers/ticket/presenter/machine.js`. Modify `mods/bakers/ticket/model.js` (`Run.runner: string | null`, the run's own runner), `ticket/terminal.js` (`runReason`), its callers (`view/context.js`, `view/document.js`, `view/actions.js`),
`ticket/view/inspector.js`. Test `tests/ticket/terminal.test.ts`, `tests/ticket/view/` (the panel's test), `tests/ticket/repository.test.ts`.

**Interfaces, produced:** `runMachine(ticket: { runs, claim_machine }): { name: string, connection: Connection | null } | null` in `ticket/terminal.js` (null without an active run or a known machine);
`machineLine(ticket): { text: string, reason: string, join: boolean, workspace: string | null } | null` in `presenter/machine.js` (null when connected, or a terminal is there).

- [ ] **Step 1: Failing tests:** the run's runner is on `cw-framework`, which Herdr calls `worker`, connected: no line and `runReason` is `NO_TERMINAL` until a terminal is there; `krew-prod` unreachable: "Runs on krew-prod, not reachable" and its reason, and `runReason` is
  "The run is on krew-prod, which is not reachable: <reason>"; the ticket was moved to another runner during the run: the run's runner counts; runner not readable and `claim_machine` fits one machine: that one; fits none: the reason "It is not among your bakers machines";
  connecting: "Runs on krew-prod, connecting"; connected, `verified: false`, no terminal: `runReason` is "Herdr is signed in to krew-prod as bakers, not as the user its runs belong to. Its owner can change SSH user in Manage bakers", the user taken from the address. `ticket-join` performs `["machine.signin", <the workspace of the ticket's project>]` and shows only with `join`.
- [ ] **Step 2:** they fail. **Step 3:** implement; the line is `ticket-machine` in the `agent-section`, under the status line. **Step 4:** they pass. **Step 5:** commit `feat(ticket): say why a run's machine is not reachable`.

### Task 7: An OR group in the query

**Files:** Modify `mods/bakers/core/api.js` (`Query.any?: Condition[]`), `mods/bakers/list/query.js` (`query.any: (ctx) => Condition[] | undefined`), `mods/bakers/ticket/list/closed.js`, `tests/fixtures/jsonapi-server.ts`.
Test `tests/core/api.test.ts`, `tests/list/run.test.ts`, `tests/ticket/list.test.ts`, `tests/contract/api.contract.test.ts`.

- [ ] **Step 1: Failing tests:** `any` of two conditions sends `filter[any][group][conjunction]=OR` and both conditions with `[memberOf]=any`, beside the ANDed `f0`…; one condition is sent as a plain one; through dropsh two reject with "Filtering by machine and No machine together needs a newer bakers CLI".
  Closed list with `machines: ["m1", "none"]`: `conductor_id.machine.id IN [m1]` or `conductor_id.id IS NULL`; with none chosen no condition. Contract: the group is accepted by the real server and equals the two single reads together.
- [ ] **Step 2:** they fail. **Step 3:** implement; `ticket/view/list.js` passes `machines` in the query's context. **Step 4:** they pass. **Step 5:** commit `feat(list): closed tickets by machine`.

### Task 8: The Machines filter

**Files:** Create `mods/bakers/machine/presenter/filter.js`, `mods/bakers/machine/view/filter.js`. Modify `machine/state.js`, `machine/register.js` (route `machine.filter`, popup, 300 px), `ticket/filter.js`, `ticket/view/list.js`, `ticket/view/rail.js`, `ticket/view/status.js`.
Test `tests/machine/filter.test.ts`, `tests/ticket/filter.test.ts`.

**Interfaces, produced:**
- in `machine/state.js`: `NO_MACHINE = "none"`, `chosenMachines(): string[]`, `setMachineChoice(ids: string[])`, `toggleMachine(id: string)`, `pruneMachines(known: string[])` (keeps `none`)
- in `machine/presenter/filter.js`: `machineRows(): Row[]`, `machinesLabel(chosen, machines): string` ("Machines: all", "Machines: vps", "Machines: vps +1", "Machines: none")
- in `ticket/filter.js`: `applyFilter(records, f, { user, projects, machines, machineOf })`, `counts(…, projects, machines, machineOf)` and `isActive(f, user, projects, machines)`; `machineOf: (runner: string) => string | null`

- [ ] **Step 1: Failing tests:** `m1` chosen: only tickets whose runner is on it; `none`: only those without a runner; both: either; a ticket of a runner that is not known: only without a choice; ANDed with Projects, Mine and State, and the other controls' counts follow it (AC8).
  Row notes "Connected · 7/20", "This computer", "No SSH address", "Not reachable · 0/4"; a click toggles and keeps the popup open, All machines clears and closes; the popup performs nothing else (AC9). `filter-machines` stands right after `filter-projects`.
  Clear, the rail and the status click empty `bakers.machines` and keep `bakers.projects`. Runners not read yet with a choice: "Loading tickets…"; their read failed: the failure. A chosen machine that is gone from a good load leaves the choice; a failed load keeps it.
- [ ] **Step 2:** they fail. **Step 3:** implement; the popup extends `PopupList` as `project/view/filter.js` does, but reads the state the window loaded instead of loading. **Step 4:** they pass; update the golden snapshot for the new control only.
- [ ] **Step 5:** commit `feat(ticket): filter the Tickets list by machine`.

### Task 9: Documentation and the whole check

**Files:** `README.md` (filter bar; a section *Machines*: what is connected, how to take part, where the known-hosts file is, how to remove the entries), `docs/architecture.md` (files, routes, actions, window task, shared keys, *Reading and writing*: `machine/entries.js` is the only place that changes Herdr's machines),
`docs/herdr-reference.md` (`hc machine` facts of the spec, with the version).

- [ ] **Step 1:** write them. **Step 2:** `bun run check` passes with the coverage floor kept. **Step 3:** `bun run test:contract`, `bun run herdr-check` and `bun run test:e2e` pass, locally or in CI. **Step 4:** commit `docs: machines connected on their own`.
- [ ] **Step 5:** ask the person for the manual checks M1 to M6 of the ticket's test plan; they need Herdr and the private network.
