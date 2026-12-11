# wl-copy and wl-paste from wl-clipboard, run through wl-clipboard-session.sh,
# which finds the compositor's socket when WAYLAND_DISPLAY is missing or stale.
{
  pkgs,
  lib,
  ...
}: let
  session = pkgs.writeShellApplication {
    name = "wl-clipboard-session";
    runtimeInputs = [pkgs.coreutils];
    text = builtins.readFile ./wl-clipboard-session.sh;
  };
  wrap = tool:
    pkgs.writeShellScriptBin tool ''
      exec ${lib.getExe session} ${pkgs.wl-clipboard}/bin/${tool} "$@"
    '';
in
  pkgs.symlinkJoin {
    name = "wl-clipboard-session";
    paths = [(wrap "wl-copy") (wrap "wl-paste")];
  }
