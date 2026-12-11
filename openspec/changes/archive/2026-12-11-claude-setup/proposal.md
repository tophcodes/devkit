# Proposal

## Why

devkit ships Claude Code skills, commands, hooks and rules together with the CLIs they call. Each kind sat in its own top-level directory, so a skill and the binary it needs lived apart, and a machine could switch off a whole plugin but no single skill. This change records how the setup is organised now, so the next feature follows the same shape.

## What Changes

- Each directory under `claude/` is one feature. It names the skills, commands, hooks and rules it brings, and the CLIs and environment variables they need.
- The Home Manager module `claude` builds the skills, commands and hooks of all enabled features into one Claude Code plugin named `devkit`. Its skills and commands appear as `devkit:<name>`.
- The module links each enabled feature's rules to `~/.claude/rules/devkit/<feature>/`, because a plugin cannot carry rules.
- `devkit.claude.features.<name>.enable` switches a single feature on or off. Every feature is on by default.
- **BREAKING**: the separate plugins `jj-guard` and `prose-guard`, their options `devkit.claude.plugins.<name>.enable`, and `lib.mkClaudePlugin` are removed. The skill `devkit` is renamed to `project` and is now `devkit:project`.

## Capabilities

### New Capabilities

- `claude-setup`: how devkit packages and installs its Claude Code features: the feature layout, the one plugin, the per-feature switch and where rules land.

### Modified Capabilities

None.

## Impact

- `modules/claude.nix`, the directories under `claude/`, `flake.nix` and the README.
- Machines that import `modules.homeManager.claude`: skills and commands change their names to `devkit:<name>`, and the rules move from `~/.claude/rules/devkit/` into one subdirectory per feature.
- The infra repository's rule that names the project skill.
