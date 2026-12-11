# Tasks

## 1. Labels

- [x] 1.1 Make `claude-statusline` set `claude.context` and `claude.limits` when a value changed; verify with `hc get <t> --json` in a running session
- [x] 1.2 Make `claude-statusline` set `claude.model` when it changed; verify with `hc get <t> --json` in a running session

## 2. Bar and segments

- [x] 2.1 Add the status bar row to the layout with the session, context, limits and model blocks; verify `layouts/workbench.test.mjs` and a screenshot of the bar
- [x] 2.2 Add the limits segment and popup in the look of herdr-usage-limits; verify against `~/.cache/claude-code-usage.json`
- [x] 2.3 Add the context segment in the look of herdr-context-monitor, toggling the Context panel; verify by switching between two sessions
- [x] 2.4 Add the session segment and popup; verify with a space in a muster session and one outside
- [x] 2.5 Add the model segment at the bar's right end; verify by switching between agents on two models
