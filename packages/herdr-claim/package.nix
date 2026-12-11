# `herdr-claim`, which an agent calls to declare the OpenSpec tasks it works
# on as the `herdr.tasks` label of its herdr-core terminal.
{pkgs, ...}:
pkgs.writeShellApplication {
  name = "herdr-claim";
  runtimeInputs = [pkgs.coreutils pkgs.gnused pkgs.gnugrep pkgs.gawk pkgs.jujutsu pkgs.git];
  text = builtins.readFile ./claim.sh;
}
