# change-board fixtures

Output of the OpenSpec CLI 2.0.0, as the board's command runs it. For each repository,
`<name>.list.json` holds `openspec list --all --json` and `<name>.status.json` holds
`openspec status --all --json`.

| Name | Repository |
|------|------------|
| `infra` | The fleet repository: archived changes, open ones without a task done, one with every task done. |
| `devkit` | devkit with the workbench changes open: one with 14 of 24 tasks done. |
| `idea` | devkit after `openspec new change board-idea --schema idea`. |
| `promoted` | The same after `board-idea`'s `.openspec.yaml` got `schema: spec-driven` and lost `skip_specs: true`. |
| `none` | A folder outside any OpenSpec repository. |

## Trimming

Each file keeps a few changes. A `status` entry keeps `changeName`, `schemaName`,
`changeRoot` and `isComplete`, and drops the artifact lists. Paths under the home folder
read `/home/user/<repository>`.
