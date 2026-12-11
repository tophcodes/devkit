{
  description = "Shared project foundation: dev shell, formatter, checks and templates";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-parts.url = "github:hercules-ci/flake-parts";
    treefmt-nix = {
      url = "github:numtide/treefmt-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # Only the template checks use it; projects declare it themselves.
    import-tree.url = "github:vic/import-tree";
    # Session directories and bookmarks for agents; modules.nixos.herdr installs it.
    muster = {
      url = "github:tophcodes/muster";
      inputs.nixpkgs.follows = "nixpkgs";
      inputs.flake-parts.follows = "flake-parts";
    };
  };

  outputs = inputs @ {
    self,
    nixpkgs,
    flake-parts,
    import-tree,
    ...
  }:
    flake-parts.lib.mkFlake {inherit inputs;} ({flake-parts-lib, ...}: let
      devkitModule = flake-parts-lib.importApply ./modules/devkit.nix {localInputs = inputs;};

      # Evaluates a template's flake with this checkout as its devkit input, so
      # `nix flake check` here builds every template offline.
      templateFlake = path: let
        templateInputs = {
          self =
            flake
            // {
              outPath = path;
              inputs = templateInputs;
            };
          inherit nixpkgs flake-parts import-tree;
          devkit = self;
        };
        flake = (import (path + "/flake.nix")).outputs templateInputs;
      in
        flake;
    in {
      imports = [
        flake-parts.flakeModules.flakeModules
        devkitModule
      ];

      flake = {
        flakeModules.default = devkitModule;
        modules.homeManager.claude = flake-parts-lib.importApply ./modules/claude.nix {localInputs = inputs;};
        # Links the herdr workbench from a devkit checkout; see herdr/README.md.
        modules.homeManager.herdr = ./modules/herdr.nix;
        # A machine the workbench's tabs run on: hx, jj, git, muster, the
        # status and muster hooks and optionally the boot unit for herdr-core.
        modules.nixos.herdr = flake-parts-lib.importApply ./modules/herdr-machine.nix {localInputs = inputs;};
        # Helix with the diff-base commands and the stale indicator the workbench uses.
        overlays.helix = import ./packages/helix/overlay.nix;
        templates.python = {
          path = ./templates/python;
          description = "Python project with pytest and ruff";
        };
      };

      perSystem = {
        pkgs,
        system,
        ...
      }: {
        packages = rec {
          prose-check = pkgs.callPackage ./packages/prose-check/package.nix {};
          jj-where = pkgs.callPackage ./packages/jj-where/package.nix {};
          claude-statusline = pkgs.callPackage ./packages/claude-statusline/package.nix {inherit jj-where;};
          claude-herdr-status = pkgs.callPackage ./packages/claude-herdr-status/package.nix {};
          herdr-claim = pkgs.callPackage ./packages/herdr-claim/package.nix {};
          # The Context panel's session reader; its build runs the reader's tests.
          context-facey-reader = pkgs.callPackage ./packages/context-facey-reader/package.nix {};
          system-diff = pkgs.callPackage ./packages/system-diff/package.nix {};
          pt = pkgs.callPackage ./packages/pt/package.nix {};
          wl-clipboard-session = pkgs.callPackage ./packages/wl-clipboard-session/package.nix {};
          openspec-skills = pkgs.callPackage ./packages/openspec-skills/package.nix {};
          # The CLI the openspec skills call, at the version they were generated from.
          inherit (pkgs) openspec;
          inherit ((pkgs.extend self.overlays.helix)) helix;
        };
        # The style rules quote the phrases they forbid.
        devkit.fixtures = ["**/testdata/**" "packages/prose-check/styles/**" "herdr/mods/agent-chat/fixtures/*.jsonl"];

        checks.template-python =
          pkgs.linkFarmFromDrvs "template-python"
          (builtins.attrValues (templateFlake ./templates/python).checks.${system});

        checks.context-facey-reader = self.packages.${system}.context-facey-reader;

        # Runs the node tests of the herdr mods and layout. file-finder's listing calls jj, git and ripgrep.
        checks.herdr-mods = pkgs.runCommand "herdr-mods" {nativeBuildInputs = [pkgs.nodejs pkgs.git pkgs.jujutsu pkgs.ripgrep];} ''
          export HOME=$TMPDIR
          cd ${./herdr}
          node --test $(find . -name '*.test.mjs')
          touch $out
        '';

        # Runs pt against a stand-in for hc, with the popup side in a pseudo-terminal.
        checks.pt = pkgs.runCommand "pt" {nativeBuildInputs = [pkgs.bash pkgs.coreutils pkgs.procps pkgs.jq pkgs.util-linux];} ''
          bash ${./packages/pt/pt.test.sh} ${./packages/pt/pt.sh}
          touch $out
        '';

        # Runs wl-clipboard-session.sh against a stand-in tool and socat sockets.
        checks.wl-clipboard-session = pkgs.runCommand "wl-clipboard-session" {nativeBuildInputs = [pkgs.bash pkgs.coreutils pkgs.socat];} ''
          bash ${./packages/wl-clipboard-session/wl-clipboard-session.test.sh} ${./packages/wl-clipboard-session/wl-clipboard-session.sh}
          touch $out
        '';

        # Evaluates modules.nixos.herdr on a container and checks the files and
        # variables it renders for muster.
        checks.herdr-machine = let
          machine = nixpkgs.lib.nixosSystem {
            inherit system;
            modules = [
              self.modules.nixos.herdr
              {
                boot.isContainer = true;
                system.stateVersion = "26.05";
                devkit.herdr.muster.sessionPlaces."/srv/repos" = "/srv/sessions";
              }
            ];
          };
          inherit (machine) config;
          etc = name: pkgs.writeText name config.environment.etc."claude-code/managed-settings.d/${name}".text;
        in
          assert builtins.elem inputs.muster.packages.${system}.default config.environment.systemPackages;
            pkgs.runCommand "herdr-machine" {nativeBuildInputs = [pkgs.jq];} ''
              muster=${pkgs.lib.getExe inputs.muster.packages.${system}.default}
              $muster --version
              jq -e --arg m "$muster" '
                .hooks.PreToolUse == [{matcher: "Write|Edit|MultiEdit|NotebookEdit",
                  hooks: [{type: "command", command: ($m + " hook pretooluse")}]}]
                and .hooks.Stop == [{hooks: [{type: "command", command: ($m + " hook stop || exit 1")}]}]
                and .env == {MUSTER_SESSION_PLACES: "/srv/repos=/srv/sessions"}
              ' ${etc "61-muster.json"}
              jq -e '.hooks.Stop | length == 1' ${etc "60-herdr.json"}
              test '${config.environment.sessionVariables.MUSTER_SESSION_PLACES}' = /srv/repos=/srv/sessions
              touch $out
            '';
      };
    });
}
