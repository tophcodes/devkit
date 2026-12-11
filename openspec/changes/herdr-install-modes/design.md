## Context

`modules/herdr.nix` builds `home.file` entries for `layouts/workbench.json` and each listed mod folder, all sourced with `mkOutOfStoreSymlink "${checkout}/herdr/${path}"`. The keys activation reads `../herdr/keys.json` from the store already.

## Goals / Non-Goals

**Goals:** one option that selects the source of the installed paths; the same path set in both modes.

**Non-Goals:** changing which mods the workbench installs; restarting herdr-app from activation.

## Decisions

- **Store mode sources the paths from the module's own repository** (`../herdr/<path>` relative to `modules/herdr.nix`). That is the devkit revision the consumer's flake evaluates, so it follows `flake.lock` and `FLEET_DEV` overrides without extra wiring.
- **One path list for both modes.** The mode only picks the `source` of each `home.file` entry, which keeps "both modes install the same paths" true by construction.
- **Folders, not files, as entries.** Mod folders stay single entries in both modes; herdr-app reads them as directories either way.

## Risks / Trade-offs

- Store mode has no hot reload: an edit to a mod needs a commit, a lock bump and a switch. → Hosts that develop the workbench stay on `dev`.
- herdr-app loads a mod folder that appears after the window started only after a window restart; a mode switch replaces every link at once. → A switch between modes is followed by a window restart (see open questions).

## Open Questions

- Which mode is the default.
- Whether a mode switch should restart the herdr window, or only print that it needs one.
- How `herdr-sync` (rsync of the mods to a remote herdr-app such as vasa) relates to the modes: keep it as a dev tool, or let store mode drive it from the pinned revision.
