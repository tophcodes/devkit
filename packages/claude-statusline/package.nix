# Claude Code's status line: session title, model and context, where the work
# stands in jj or git, and the references the agent filed on its erker session.
# devkit's Home Manager module `claude` points `statusLine.command` in the
# Claude Code settings at `bin/claude-statusline`.
{
  pkgs,
  jj-where,
  ...
}:
pkgs.writeShellApplication {
  name = "claude-statusline";
  runtimeInputs = [pkgs.coreutils pkgs.jq pkgs.git pkgs.gnused pkgs.gnugrep jj-where];
  text = builtins.readFile ./statusline.sh;
}
