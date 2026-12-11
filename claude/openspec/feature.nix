# The skills OpenSpec generates and the CLI they call, at the version they were
# generated from.
{packages, ...}: {
  skills = packages.openspec-skills;
  packages = [packages.openspec];
  # OpenSpec reports usage to its authors unless this is set.
  sessionVariables.OPENSPEC_TELEMETRY = "0";
}
