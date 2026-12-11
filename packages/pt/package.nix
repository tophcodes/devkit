# pt runs a command in a popup terminal over the herdr session it is called
# from (see pt.sh). It calls `hc`, which the machine provides: herdr-app on a
# desktop, herdr-core on a machine the tabs run on.
{pkgs, ...}:
pkgs.writeShellApplication {
  name = "pt";
  runtimeInputs = [pkgs.coreutils pkgs.procps pkgs.jq];
  text = builtins.readFile ./pt.sh;
}
