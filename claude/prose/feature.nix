# Checks written prose against the writing rules: flags a file after it is
# written, refuses an issue, PR or commit message before it goes out.
{
  pkgs,
  packages,
  ...
}: {
  skills = ./skills;
  rules = ./rules;
  runtimeInputs = [pkgs.jq packages.prose-check];
  # The skills call prose-check as well.
  packages = [packages.prose-check];
  hooks = {
    PostToolUse = [
      {
        matcher = "Write|Edit";
        hooks = [{script = ./hooks/prose-written.sh;}];
      }
    ];
    PreToolUse = [
      {
        matcher = "Bash";
        hooks = [{script = ./hooks/prose-outbound.sh;}];
      }
    ];
  };
}
