# Kit `toolchain`

Adds to the VM of every ticket what `bun run check` needs and the base image lacks: Bun, `zip`,
`unzip` and `ssh`. Switched on by `runtime.kits` in `.bakers/project.config.js`.

- **Bun** comes from its official image.
- **`zip`, `unzip`, `ssh`** come from Ubuntu 22.04, whose glibc is older than the VM's, so they run
  there. Their libraries lie apart in `/opt/toolchain/lib` and each program finds them by its rpath:
  nothing of the VM's system is overwritten, and no child process sees a changed library path.

## The Bun version

`packageManager` in `package.json` pins it. `tests/toolchain.test.ts`, part of `bun run check`, fails
when another place differs: `engines`, `args.bun.default` in `toolchain.yaml`, `BUN_VERSION` in
`ci.yml`, `tests/shots/Dockerfile`, the install command in `README.md`. Raise all of them together.

## When a change takes effect

The runner reads the kit from the project's checkout, never from a ticket's worktree: a change works
after its merge, once that checkout is updated. The runner sees the changed files and restarts itself
(by hand only with `restart_on_change: false`, or when its log says it cannot). So **updating the
checkout is the moment to pick**: do it when no VM holds work that matters.

- **The first time**, VMs made without a kit are replaced at their ticket's next run. Their database and
  uncommitted work are lost. VMs made with other kits, such as the machine's own, are refused as below.
- **After a later change** of any file here but this one, the Bun version included, the runner refuses
  VMs made with the old kit. Its message gives the command that removes one (`MSB_HOME=… msb rm -f <vm>`); that
  too loses the VM's database and uncommitted work. The ticket's next run makes a new VM.
