# Keeps the agent's git read-only in colocated jj repositories and answers with
# the jj equivalent.
{pkgs, ...}: {
  skills = ./skills;
  commands = ./commands;
  rules = ./rules;
  runtimeInputs = [pkgs.jq];
  hooks.PreToolUse = [
    {
      matcher = "Bash";
      hooks = [
        {
          "if" = "Bash(git *)";
          script = ./hooks/git-readonly.sh;
        }
      ];
    }
  ];
}
