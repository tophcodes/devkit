# Runs a command that prompts on a terminal in a herdr popup Toph answers.
{packages, ...}: {
  skills = ./skills;
  packages = [packages.pt];
}
