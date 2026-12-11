# Home Manager module with the Claude Code setup shared across machines. Each
# directory under claude/ is a feature: its feature.nix names the skills,
# commands, hooks and rules it brings, and the CLIs they call. The enabled
# features' skills, commands and hooks become the one plugin `devkit`, so they
# appear as `devkit:<name>`. Plugins cannot carry rules, so those are linked to
# ~/.claude/rules/devkit/<feature> instead.
#
# `devkit.claude.features.<name>.enable = false` turns a single feature off,
# `devkit.claude.statusline.enable = false` the status line.
#
# A feature.nix takes {pkgs, packages} and returns any of:
#   skills, commands, rules  directories
#   hooks                    the shape of hooks.json, with `script` (a shell
#                            file) in place of `type` and `command`
#   runtimeInputs            what the hook scripts find on PATH
#   packages                 CLIs installed with the feature
#   sessionVariables         environment the feature needs
{localInputs}: {
  config,
  lib,
  pkgs,
  ...
}: let
  src = localInputs.self;
  packages = localInputs.self.packages.${pkgs.stdenv.hostPlatform.system};
  cfg = config.devkit.claude;

  featureDir = src + "/claude";
  features = lib.mapAttrs (name: _: import (featureDir + "/${name}/feature.nix") {inherit pkgs packages;}) (
    lib.filterAttrs (_: type: type == "directory") (builtins.readDir featureDir)
  );
  enabled = lib.filterAttrs (name: _: cfg.features.${name}.enable) features;

  # writeShellApplication writes its own shebang above the text.
  withoutShebang = text: let
    lines = lib.splitString "\n" text;
  in
    if lib.hasPrefix "#!" (lib.head lines)
    then lib.concatStringsSep "\n" (lib.tail lines)
    else text;

  # A hook script becomes a writeShellApplication with the feature's
  # runtimeInputs; the build fails on a shellcheck finding. An empty `args`
  # makes Claude Code run the command directly, without a shell in between.
  hookEntry = feature: entry: let
    bin = lib.removeSuffix ".sh" (baseNameOf entry.script);
    app = pkgs.writeShellApplication {
      name = bin;
      runtimeInputs = feature.runtimeInputs or [];
      # The hook scripts set these themselves and leave errexit off.
      bashOptions = ["nounset" "pipefail"];
      text = withoutShebang (builtins.readFile entry.script);
    };
  in
    {
      type = "command";
      command = "${app}/bin/${bin}";
      args = [];
    }
    // removeAttrs entry ["script"];

  featureHooks = feature: lib.mapAttrs (_: map (group: group // {hooks = map (hookEntry feature) group.hooks;})) (feature.hooks or {});
  hooks = lib.zipAttrsWith (_: lib.concatLists) (map featureHooks (lib.attrValues enabled));

  json = pkgs.formats.json {};

  # Copies every entry of each feature's <kind> directory into $out/<kind>, and
  # fails when two features bring an entry of the same name.
  collect = kind: let
    dirs = lib.concatMap (f: lib.optional (f ? ${kind}) f.${kind}) (lib.attrValues enabled);
  in
    lib.concatMapStrings (dir: ''
      for entry in ${dir}/*; do
        target=$out/${kind}/$(basename "$entry")
        if [[ -e $target ]]; then
          echo "two devkit features bring ${kind}/$(basename "$entry")" >&2
          exit 1
        fi
        cp -r "$entry" "$target"
      done
    '')
    dirs;

  plugin = pkgs.runCommand "claude-devkit" {} ''
    mkdir -p $out/.claude-plugin $out/hooks $out/skills $out/commands
    cp ${json.generate "plugin.json" {
      name = "devkit";
      description = "Toph's shared Claude Code setup: skills, commands and hooks.";
    }} $out/.claude-plugin/plugin.json
    cp ${json.generate "hooks.json" {inherit hooks;}} $out/hooks/hooks.json
    ${collect "skills"}
    ${collect "commands"}
  '';
in {
  options.devkit.claude = {
    features =
      lib.mapAttrs (name: _: {
        enable = lib.mkOption {
          type = lib.types.bool;
          default = true;
          description = "Whether to install devkit's ${name} feature.";
        };
      })
      features;

    statusline.enable = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = "Whether to point Claude Code's status line at claude-statusline.";
    };
  };

  config = {
    # Claude Code writes ~/.claude/settings.json itself at runtime (model,
    # theme, enabled plugins), so programs.claude-code.settings, which replaces
    # the file with a read-only store link, would drop those. This merges the
    # one statusLine key into the existing file instead.
    home.activation.devkitClaudeStatusline = lib.mkIf cfg.statusline.enable (lib.hm.dag.entryAfter ["writeBoundary"] ''
      settings_file="$HOME/.claude/settings.json"
      if [[ ! -f "$settings_file" ]]; then
        $DRY_RUN_CMD mkdir -p "$(dirname "$settings_file")"
        $DRY_RUN_CMD printf '{}' >"$settings_file"
      fi
      $DRY_RUN_CMD cp "$settings_file" "$settings_file.bak.$(date +%s)"
      $DRY_RUN_CMD ${pkgs.jq}/bin/jq \
        --arg cmd "${packages.claude-statusline}/bin/claude-statusline" \
        '.statusLine = {type: "command", command: $cmd}' \
        "$settings_file" >"$settings_file.tmp"
      $DRY_RUN_CMD mv "$settings_file.tmp" "$settings_file"
    '');

    programs.claude-code = {
      enable = true;
      plugins.devkit = plugin;
    };

    # A subdirectory per feature, so a machine keeps rules of its own next to
    # these: Claude Code reads rules/ recursively.
    home.file = lib.mapAttrs' (name: f: lib.nameValuePair ".claude/rules/devkit/${name}" {source = f.rules;}) (
      lib.filterAttrs (_: f: f ? rules) enabled
    );

    home.packages = lib.concatMap (f: f.packages or []) (lib.attrValues enabled);
    home.sessionVariables = lib.mkMerge (map (f: f.sessionVariables or {}) (lib.attrValues enabled));
  };
}
