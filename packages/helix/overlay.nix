# Overlay that patches Helix for the herdr workbench (herdr/README.md):
# - `:diff-base [commit]` diffs every document against a commit, given as its
#   full id; without an argument, or in a repository without that commit,
#   against HEAD.
# - `:diff-base-file <path>` diffs the current document against a file.
# - The statusline element `file-stale-indicator` shows `[stale]` when the file
#   on disk changed after the document last read or wrote it.
# - When HERDR_OPEN is set, which only the workbench mods do when they start
#   hx, A-F12, A-F11, A-F10, A-F9 and A-F8 run the commands the mods press them
#   for. These bindings merge after the user and workspace configs, so neither
#   can shadow them; outside the workbench the keys stay unbound. A-F8 runs
#   `:herdr-buffer-close`, which quits helix when it closes the last document
#   with a path and no remaining buffer is modified.
# - When HERDR_OPEN is set, hx writes its open buffers to `$HERDR_OPEN.buffers`
#   whenever they or the focused one change, as JSON
#   `{"current": <path or null>, "buffers": [<path>, …]}` in buffer order.
# nixpkgs builds helix-unwrapped and wraps it as helix, so the patches go on
# helix-unwrapped. They are appended to the patches already there, so an
# overlay applied after this one can append more.
_final: prev: {
  helix-unwrapped = prev.helix-unwrapped.overrideAttrs (old: {
    patches = (old.patches or []) ++ [./diff-base.patch ./herdr-keys.patch];
  });
}
