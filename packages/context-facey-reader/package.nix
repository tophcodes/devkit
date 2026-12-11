# `context-facey-reader`, the read-only session reader of the workbench's Context panel
# (herdr/mods/context-facey). The panel runs it through herdr-core on the machine the agent
# runs on, so modules.nixos.herdr installs it on every such machine. It takes one
# `--request <json>` and prints one JSON answer; the protocol is the one of the upstream
# herdr-context-facey mod, whose Python reader this is (see herdr/NOTICE).
#
# The build runs the reader's unittest suite. lsof is an optional match source: it names the
# transcript the agent process holds open when no transcript label is given.
{pkgs, ...}:
pkgs.stdenvNoCC.mkDerivation {
  pname = "context-facey-reader";
  version = "0.1.0";
  src = ./.;
  nativeBuildInputs = [pkgs.makeWrapper];
  nativeCheckInputs = [pkgs.python3];
  doCheck = true;
  checkPhase = ''
    runHook preCheck
    python3 -B -m unittest discover -s tests
    runHook postCheck
  '';
  installPhase = ''
    runHook preInstall
    mkdir -p $out/share/context-facey-reader
    cp -r inspect_session.py reader $out/share/context-facey-reader/
    makeWrapper ${pkgs.python3.interpreter} $out/bin/context-facey-reader \
      --add-flags "-B -E -s $out/share/context-facey-reader/inspect_session.py" \
      --prefix PATH : ${pkgs.lib.makeBinPath [pkgs.lsof]}
    runHook postInstall
  '';
  meta = {
    description = "Read-only reader of local agent session transcripts for the Context panel";
    license = pkgs.lib.licenses.mit;
    mainProgram = "context-facey-reader";
  };
}
