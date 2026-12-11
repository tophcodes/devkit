# claude-setup Specification

## Purpose
Defines how devkit packages its Claude Code skills, commands, hooks and rules into features, and how a machine installs and selects them.

## Requirements

### Requirement: A feature is one directory
Each directory under `claude/` SHALL be one feature, described by its `feature.nix`. A feature SHALL bring its own skills, commands, hooks, rules, and the CLIs and environment variables they need. Deleting a feature SHALL remove one directory.

#### Scenario: A skill that calls a CLI
- **WHEN** a feature's skill calls `pt`
- **THEN** that feature's `feature.nix` lists `pt` among its packages, and enabling the feature installs both the skill and `pt`

### Requirement: One plugin named devkit
The Home Manager module `claude` SHALL install the skills, commands and hooks of all enabled features as a single Claude Code plugin named `devkit`.

#### Scenario: Calling a skill
- **WHEN** the feature `popup-terminal` is enabled
- **THEN** a Claude Code session lists its skill as `devkit:popup-terminal`

#### Scenario: Hooks of several features
- **WHEN** two enabled features both register a `PreToolUse` hook on `Bash`
- **THEN** the plugin runs both hooks

### Requirement: Rules next to the plugin
The module SHALL link each enabled feature's rules to `~/.claude/rules/devkit/<feature>/`, so a machine can keep rules of its own next to them under `~/.claude/rules/`.

#### Scenario: A feature with rules
- **WHEN** the feature `jj` is enabled
- **THEN** its rules are readable under `~/.claude/rules/devkit/jj/`

### Requirement: One switch per feature
The module SHALL offer `devkit.claude.features.<name>.enable` for every feature, defaulting to true. A disabled feature SHALL install none of its skills, commands, hooks, rules, packages or environment variables.

#### Scenario: Turning a feature off
- **WHEN** a machine sets `devkit.claude.features.prose.enable = false`
- **THEN** the plugin has no `prose-review` skill and no prose hooks, and `~/.claude/rules/devkit/prose/` does not exist

### Requirement: Names are unique across features
Building the plugin SHALL fail when two enabled features bring a skill or command of the same name, and the error SHALL name the entry.

#### Scenario: Two features bring the same skill
- **WHEN** two enabled features each contain `skills/review`
- **THEN** the build fails with a message naming `skills/review`

### Requirement: Hook scripts are checked at build time
Each hook script SHALL run with exactly the CLIs its feature lists for its hooks on `PATH`, and building the plugin SHALL fail on a shellcheck finding in a hook script.

#### Scenario: A hook script with a shellcheck finding
- **WHEN** a hook script uses an unquoted variable that shellcheck flags
- **THEN** building the plugin fails
