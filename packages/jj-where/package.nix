# Where the work in a jj repository stands (repository, bookmark, distance,
# remote state, changed files, parent subject) as key=value lines, for the
# shell prompt and claude-statusline to render the same way. jj comes from
# PATH so the version that writes the repository also reads it.
{pkgs, ...}:
pkgs.writeShellApplication {
  name = "jj-where";
  runtimeInputs = [pkgs.coreutils pkgs.gnugrep pkgs.gnused];
  text = builtins.readFile ./jj-where.sh;
}
