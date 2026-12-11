---
name: popup-terminal
description: Run a command that needs Toph at a terminal through `pt`, which opens it in a floating terminal over the herdr session, for a prompt (a PIN, a password, sudo, an SSH host-key question, `agenix rekey` with a YubiKey) or an interactive tool whose result you need back (`tuicr --stdout` for a review). Use before running such a command from the Bash tool, and when a command failed with "no tty", "inappropriate ioctl for device", "a terminal is required" or a pinentry error.
---

# Commands that need Toph at a terminal

The Bash tool runs without a terminal. A command that prompts on the terminal
fails there, and an interactive tool cannot draw.

When the session runs in hc (`HC_TERMINAL_ID` is set), run such a command with
`pt`. It opens the command in a floating terminal over the work area of your
herdr session, and lists it under the session in the sidebar until it closes.
Toph answers there. Without hc, hand the command to Toph instead.

```sh
pt --name rekey just rekey
pt --name 'Review my change' tuicr -r @- --stdout
pt 'git log --oneline | head -20'
```

pt's flags go before the command; the command words are joined into one bash
command line, so quote a pipeline as one word.

- **Waiting (default):** pt returns when the command ends, with its stdout on
  stdout, its stderr on stderr and its exit code. Meanwhile herdr shows your
  session as waiting for Toph. A Bash tool call ends after at most ten minutes;
  when it ends first, the output arrives later as a message instead. Run a
  long one with `run_in_background`, or use `--async`.
- **`--async`:** pt returns at once. When the command ends, its exit code and
  output arrive as a message in your conversation, or with `--out <file>` its
  stdout lands in that file and no message comes.
- **`--name <title>`** titles the floating terminal and its sidebar line.
- **`--no-wait`** closes the floating terminal when the command ends; without
  it, the terminal waits for Toph to press Enter.

Output of programs that draw on stdout (`less`, `vim`) arrives as screen
drawing. Hidden input never comes back, so a PIN or password never enters the
conversation.
