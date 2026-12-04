# Spec Delta

## MODIFIED Requirements

### Requirement: Directory roles
A repository with one product SHALL keep it at the root. A repository with more than one product SHALL keep each in `packages/<name>/` (or `crates/` in a Rust workspace). Standalone programs that serve the project SHALL be kept in `tools/<name>/`, and single-file glue without own dependencies or tests in `scripts/`. Introduced by change `distill-adr-001`.

#### Scenario: A tool
- **WHEN** a repository adds a label generator that does not ship with the product
- **THEN** its source and module are kept in `tools/label-generator/`, the flake exports it as `packages.label-generator` and `apps.label-generator`, and the justfile has a recipe of that name

#### Scenario: A script grows
- **WHEN** a script in `scripts/` gains its own dependencies or tests
- **THEN** it moves to `tools/<name>/`

#### Scenario: One product
- **WHEN** a repository ships one crate or one Python package
- **THEN** its `Cargo.toml` or `pyproject.toml` is at the repository root, next to `flake.nix`

#### Scenario: A second product
- **WHEN** a repository with one product at the root adds a second product that ships on its own
- **THEN** both move into `packages/<name>/`
