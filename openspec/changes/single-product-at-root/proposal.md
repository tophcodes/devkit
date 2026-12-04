# Proposal

## Why

"Directory roles" puts the product in `packages/<name>/` in every repository. devkit's own
Python template keeps it at the root (`pyproject.toml`, `app/`, `tests/`), and so does
every single-crate Rust repository that moves onto devkit, quadpod among them. Moving one
crate into `packages/quadpod/` would rewrite every path in its docs, its architecture checks
and its history for no second package to separate it from.

## What Changes

- A repository with one product keeps it at the root. `packages/<name>/` holds the products
  of a repository that ships more than one, and `crates/` the members of a Rust workspace.
- `tools/<name>/` and `scripts/` keep their roles.
- The global rule text that repeats the layout (`projects.md` in the fleet repository) says
  the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `architecture`: "Directory roles" distinguishes one product from several.

## Impact

- `openspec/specs/architecture/spec.md`.
- The `projects.md` rule in the fleet repository, which every agent session loads.
- No template changes: the Python template already follows the amended rule.
