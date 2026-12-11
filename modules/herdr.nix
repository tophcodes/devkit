# Home Manager module that links the herdr workbench (herdr/ in this
# repository) into the herdr-app home. Importing it makes the links. They point
# at a devkit checkout outside the store, so an edit in the checkout reloads
# the running window. keys.json stays a real file that herdr-app and the person
# edit; activation replaces each section that herdr/keys.json holds with that
# file's version and leaves the other sections alone.
{
  config,
  lib,
  pkgs,
  ...
}: let
  cfg = config.devkit.herdr;
  home = ".config/herdr-app";
  paths =
    ["layouts/workbench.json"]
    ++ map (mod: "mods/${mod}") mods;
  # Every mod the workbench uses, in its layout or as an overlay. A folder that does not exist yet
  # makes a dangling link, and herdr-app shows its block as an error.
  mods = [
    "workbench-pane"
    "remote-links"
    "wb-sidebar"
    "wb-topbar"
    "cockpit-tasks"
    "cockpit-switch"
    "cockpit-files"
    "diff-view"
    "jj-history"
    "change-board"
    "agent-monitor"
    "sb-limits"
    "sb-context"
    "sb-machines"
    "sb-session"
    "quick-actions"
    "file-finder"
    "agent-chat"
    "wb-side"
    "wb-tabs"
    "change-issue"
    "session-artifacts"
    "context-facey"
  ];
in {
  options.devkit.herdr.checkout = lib.mkOption {
    type = lib.types.str;
    default = "${config.home.homeDirectory}/code/devkit";
    description = "The devkit checkout the links point at.";
  };

  config = {
    # The file viewer (mods/remote-links) reads raster image sizes with `file`.
    home.packages =
      [pkgs.file]
      # herdr-core starts from boot, before the compositor exports its
      # environment, so its terminals lack WAYLAND_DISPLAY. These wl-copy and
      # wl-paste find the compositor's socket per call, for Claude Code's
      # image paste among others, and win over a plain wl-clipboard.
      ++ lib.optional pkgs.stdenv.hostPlatform.isLinux
      (lib.hiPrio (pkgs.callPackage ../packages/wl-clipboard-session/package.nix {}));

    home.file = lib.listToAttrs (map (path: {
        name = "${home}/${path}";
        value.source = config.lib.file.mkOutOfStoreSymlink "${cfg.checkout}/herdr/${path}";
      })
      paths);

    home.activation.herdrWorkbenchKeys = lib.hm.dag.entryAfter ["writeBoundary"] ''
      keys_file="$HOME/${home}/keys.json"
      if [[ ! -f "$keys_file" ]]; then
        $DRY_RUN_CMD mkdir -p "$(dirname "$keys_file")"
        $DRY_RUN_CMD printf '{}' >"$keys_file"
      fi
      $DRY_RUN_CMD ${pkgs.jq}/bin/jq --slurpfile section ${../herdr/keys.json} \
        '. + $section[0]' "$keys_file" >"$keys_file.tmp"
      $DRY_RUN_CMD mv "$keys_file.tmp" "$keys_file"
    '';
  };
}
