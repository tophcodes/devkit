## Why

The Home Manager module `herdr` links the workbench's layout and mods out of the store into a devkit checkout (`devkit.herdr.checkout`, default `~/code/devkit`). herdr-app then runs whatever that checkout's working copy holds, not the devkit revision the host's `flake.lock` pins. A checkout that lags behind devkit main left the window without its mods and herdr-app fell back to another layout. A host that only uses the workbench needs the pinned revision; a host where the workbench is developed needs the hot-reloading links.

## What Changes

- A new option `devkit.herdr.mode` selects how the module installs the workbench: `dev` links into the checkout as today, `store` installs the layout and mods from the Nix store at the pinned devkit revision.
- `devkit.herdr.checkout` applies in `dev` mode only.
- `store` is the default; endurance, where the workbench is developed, sets `dev`.
- Both modes install the same set of paths, so switching the mode changes where the files come from and nothing else.

## Capabilities

### New Capabilities
- `workbench-install`: how a host gets the herdr workbench's layout, mods and keys, and which revision it runs.

### Modified Capabilities

## Impact

- `modules/herdr.nix` (option, `home.file` sources).
- Hosts that import the module: endurance in infra (sets the mode it wants; today it relies on the default checkout).
- `herdr-sync` (rsync to a remote herdr-app) is untouched; see the open questions in the design.
