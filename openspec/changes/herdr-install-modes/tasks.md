## 1. Module

- [ ] 1.1 Add `devkit.herdr.mode` (enum `dev`, `store`) to `modules/herdr.nix` with the default the open question settles, and describe both values in the option text
- [ ] 1.2 Source each `home.file` entry from the checkout in `dev` mode and from `../herdr/<path>` in `store` mode; note in `devkit.herdr.checkout`'s description that it applies in `dev` mode only
- [ ] 1.3 Add a flake check that evaluates the module in both modes and asserts the same path set, with out-of-store sources in `dev` and store paths in `store`

## 2. Hosts and docs

- [ ] 2.1 Set the mode on endurance in infra explicitly
- [ ] 2.2 Describe both modes and the restart after a switch in `herdr/README.md`
