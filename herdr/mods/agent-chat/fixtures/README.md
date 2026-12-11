# agent-chat fixtures

Event streams of a headless Claude Code session, recorded from Claude Code 2.1.323.
Each `<name>.jsonl` holds every line the session wrote to stdout, in order. The
`<name>.stdin.jsonl` beside it holds every line the driver wrote to the session's stdin.

| File | What it shows |
|------|---------------|
| `chat.jsonl` | Two user turns. The second answer streams in 11 `content_block_delta` events. |
| `permission.jsonl` | A `Write` call that asks for permission as a `can_use_tool` control request; the driver allows it and the file gets written. |
| `context.jsonl` | One turn, then a `get_context_usage` control request with `detail: "summary"` and its answer. |

## Command

```sh
claude -p --input-format stream-json --output-format stream-json --verbose \
  --include-partial-messages --permission-prompts host --permission-prompt-tool stdio \
  --model haiku --safe-mode --setting-sources project --no-session-persistence \
  --tools ""      # chat and context
  --tools Write   # permission
```

Without `--permission-prompt-tool stdio`, `--permission-prompts host` sends no control
request: the session denies the call itself and emits a `system` event with subtype
`permission_denied`. The Agent SDK passes the same flag when its host answers prompts.

## Messages the host sends

A user turn:

```json
{"type":"user","message":{"role":"user","content":"…"},"parent_tool_use_id":null,"session_id":""}
```

The answer to a permission prompt names the prompt's `request_id`. These fixtures record no deny; the schema in the Claude Code binary
takes `{"behavior":"deny","message":"…"}` as the inner `response` for one.

```json
{"type":"control_response","response":{"subtype":"success","request_id":"<id>","response":{"behavior":"allow","updatedInput":{…}}}}
```

The context request; the session answers with a `control_response` carrying the same
`request_id`:

```json
{"type":"control_request","request_id":"ctx-1","request":{"subtype":"get_context_usage","detail":"summary"}}
```

## Scrubbing

The working folder of every capture reads `/home/user/probe/work`. Where a path was
split over several `input_json_delta` events, the scrub joined the pieces of the path
into one event and dropped the events that held only path text. Session ids are the
recorded ones.
