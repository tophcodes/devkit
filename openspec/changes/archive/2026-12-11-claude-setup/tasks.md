# Tasks

## 1. Verify the implementation

- [x] 1.1 Build the plugin through infra with the local devkit (`--override-input devkit`) and verify it holds every skill and command of the six features and a merged `hooks.json`
- [x] 1.2 Run `bash claude/jj/test.sh` and verify it reports no failure
- [x] 1.3 Build the Home Manager generation for endurance and verify `~/.claude/rules/devkit/` gets one link per feature with rules

## 2. Roll out

- [x] 2.1 Bump the devkit input in infra, run `just switch hm`, and verify a new session lists `devkit:project` and `devkit:popup-terminal`

## Workflow follow-up

- Archive the change, which creates `openspec/specs/claude-setup/spec.md`.
