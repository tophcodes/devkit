// How the view reaches its session: the `hc run` that starts relay.sh in a herdr-core terminal,
// and the shell snippets `exec` runs on the session's machine to write its stdin and read its
// stdout. Pure (no gpui): the node tests run the snippets against relay.sh.

// The Claude Code command line. `--permission-prompt-tool stdio` makes `--permission-prompts host`
// send each prompt as a `can_use_tool` control request; without it the session denies the call.
// `--replay-user-messages` echoes each user message, so the conversation is whole in out.jsonl
// and a view that attaches later reads it from there.
export const CLAUDE = [
  "claude", "-p",
  "--input-format", "stream-json",
  "--output-format", "stream-json",
  "--verbose",
  "--include-partial-messages",
  "--replay-user-messages",
  "--permission-prompts", "host",
  "--permission-prompt-tool", "stdio",
];

// The label that names a chat's session on its terminal, and the one that holds its folder.
export const SESSION_LABEL = "agent-chat.session";
export const DIR_LABEL = "agent-chat.dir";

// A session key as it may appear in a file name and a label: letters, digits, "-" and "_".
export const sessionKey = (s) => String(s ?? "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "chat";

// The session's folder, relative to the home of its machine (the snippets and relay.sh resolve it).
export const sessionDir = (key) => `.cache/agent-chat/${key}`;

// "vps/s3" → "s3": labels on a machine use the ids local to it.
export const localId = (id) => String(id ?? "").split("/").pop();

// The `hc` arguments that start the relay in a terminal of space `space`, tab `tab`.
// `machine` null runs it here; `folder` empty starts it in that machine's home.
export function runArgs({ machine, folder, space, tab, key, dir, relay, argv = CLAUDE }) {
  return [
    "run", "--bg", "--json", "--no-parent",
    ...(machine ? ["--on", machine] : []),
    ...(folder ? ["--cwd", folder] : []),
    "--label", `herdr.space=${localId(space)}`,
    "--label", `herdr.tab=${localId(tab)}`,
    "--label", `${SESSION_LABEL}=${key}`,
    "--label", `${DIR_LABEL}=${dir}`,
    "--", "sh", "-c", relay, "agent-chat", dir, ...argv,
  ];
}

// The terminal address in the form the app uses: `machine/t7` for another machine.
export function qualify(address, machine) {
  return machine && !String(address).includes("/") ? `${machine}/${address}` : String(address);
}

const RESOLVE = 'd=$1; case $d in /*) ;; *) d=$HOME/$d ;; esac; ';

// Appends one line ($2) to the session's stdin. Exits 3 when the relay has not made the pipe.
// Run with `sh -c WRITE agent-chat <dir> <line>`.
export const WRITE = RESOLVE + '[ -p "$d/in" ] || exit 3; printf \'%s\\n\' "$2" >"$d/in"';

// The longest piece READ returns, in bytes. A single line longer than this is never read.
export const CHUNK = 4 * 1024 * 1024;

// Prints out.jsonl from byte offset $2 on, at most CHUNK bytes. With nothing new, it waits up to
// ten seconds for more, looking every 0.2 s: a long poll that works the same on every machine.
// Run with `sh -c READ agent-chat <dir> <offset>`.
export const READ = RESOLVE + `f=$d/out.jsonl; n=$2; i=0
size() { if [ -f "$f" ]; then wc -c <"$f"; else echo 0; fi; }
while [ $(( $(size) )) -le "$n" ] && [ "$i" -lt 50 ]; do sleep 0.2; i=$((i + 1)); done
[ -f "$f" ] && tail -c +"$((n + 1))" "$f" | head -c ${CHUNK}`;

// UTF-8 length of a string, in bytes.
export function utf8Length(s) {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

// The whole lines of a piece READ printed, and how many bytes they take. The rest waits for
// the next read, when the line is complete.
export function takeLines(text) {
  const cut = String(text ?? "").lastIndexOf("\n");
  if (cut < 0) return { lines: [], bytes: 0 };
  const whole = text.slice(0, cut + 1);
  return { lines: whole.split("\n").filter((l) => l.trim()), bytes: utf8Length(whole) };
}

// A user message as one stream-json line.
export function userMessage(text) {
  return JSON.stringify({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null, session_id: "" });
}

// What the session reads as the reason for a denied call; it ends up in the call's tool result.
export const DENIED = "The person denied this in the chat view.";

// The answer to the permission prompt `requestId`: "allow" runs the call with `input` unchanged.
export function promptAnswer(requestId, behavior, input = {}) {
  const response = behavior === "allow" ? { behavior, updatedInput: input } : { behavior: "deny", message: DENIED };
  return JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: requestId, response } });
}

// Context requests carry ids with this prefix; model.js knows their answers by it.
export const CONTEXT_PREFIX = "ctx-";
export const contextRequestId = () => `${CONTEXT_PREFIX}${Date.now()}`;

// Asks the session for its context breakdown; the answer is a control_response with the same id.
export function contextRequest(id) {
  return JSON.stringify({ type: "control_request", request_id: id, request: { subtype: "get_context_usage", detail: "summary" } });
}
