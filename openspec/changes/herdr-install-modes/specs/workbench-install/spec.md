## ADDED Requirements

### Requirement: Install mode
The Home Manager module `herdr` SHALL offer the option `devkit.herdr.mode` with the values `dev` and `store`, defaulting to `store`. Switching it SHALL NOT restart herdr-app. Both modes SHALL install the same paths under `~/.config/herdr-app`: the workbench layout and every mod the module lists.

#### Scenario: Switching the mode
- **WHEN** a host changes `devkit.herdr.mode` from `dev` to `store` and switches Home Manager
- **THEN** the same layout and mod paths exist under `~/.config/herdr-app`, now pointing into the Nix store

### Requirement: Dev mode
In `dev` mode the module SHALL link each installed path out of the store to the same path under `<devkit.herdr.checkout>/herdr/`, so an edit in that checkout reaches a running herdr-app without a switch.

#### Scenario: Editing a mod in dev mode
- **WHEN** the mode is `dev` and a person edits `herdr/mods/wb-side/main.js` in the checkout
- **THEN** the running herdr-app reloads wb-side from the edited file

### Requirement: Store mode
In `store` mode the module SHALL install each path from the devkit source the host's flake evaluates, so herdr-app runs exactly the devkit revision the host's `flake.lock` pins. `devkit.herdr.checkout` SHALL have no effect in this mode.

#### Scenario: A checkout behind main
- **WHEN** the mode is `store` and `~/code/devkit` holds an older working copy than the pinned devkit revision
- **THEN** herdr-app loads the pinned revision's layout and mods

### Requirement: Keys in both modes
The activation that merges `herdr/keys.json` into the herdr-app `keys.json` SHALL behave the same in both modes.

#### Scenario: Keys after a mode switch
- **WHEN** a host switches between `dev` and `store`
- **THEN** the workbench's key sections in `~/.config/herdr-app/keys.json` are the ones from the devkit source of that switch, and the person's other sections stay
