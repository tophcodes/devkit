# Tasks

## 1. Module

- [x] 1.1 Add the `muster` flake input and install its package in `modules.nixos.herdr`; verify `nix flake check` and `muster --version` in a test build
- [x] 1.2 Register the write gate and the Stop hook in `managed-settings.d/61-muster.json`, with failures of the Stop hook mapped to exit 1; verify the rendered file in the system closure
- [x] 1.3 Add the session places option feeding `environment.sessionVariables` and the managed settings' `env`; verify both in the rendered closure
- [x] 1.4 Describe muster's part in `herdr/README.md`; verify `prose-check herdr/README.md`

## Workflow follow-up

- Fleet repository: import the module's muster part on every host, remove `modules/aspects/muster` and its use in `home/by-host/endurance` in the same deploy.
