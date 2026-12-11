// Decides which files the viewer shows as text and in which language. Pure: no herdr calls.

// The extensions of source and plain-text files.
const TEXT_EXT = new Set(
  ("txt text log csv tsv js mjs cjs jsx ts mts cts tsx json jsonc json5 yaml yml toml ini conf cfg " +
    "env properties nix rs rb erb rake gemspec py pyi go mod sum c h cc cpp cxx hpp hh java kt kts " +
    "swift m sh bash zsh fish lua sql html htm css scss sass less xml xsd vue svelte hcl tf " +
    "tfvars dot gp diff patch lock graphql gql proto rst adoc tex bib el clj ex exs erl hs ml elm " +
    "zig nim dart php pl scala groovy gradle cmake mk ttl nt nq trig jsonld rq sparql")
    .split(" ")
    .filter(Boolean),
);
// File names without a telling extension that hold text.
const TEXT_NAMES = new Set([
  "Makefile", "Dockerfile", "Containerfile", "Gemfile", "Rakefile", "Procfile", "Brewfile",
  "justfile", "Justfile", "LICENSE", "COPYING", "NOTICE", "AUTHORS", "CODEOWNERS", "README",
  ".gitignore", ".gitattributes", ".envrc", ".editorconfig", ".npmrc", ".bashrc", ".zshrc",
]);
// Extensions whose language the editor knows by another name.
const LANGUAGE = {
  mjs: "js", cjs: "js", jsx: "js", ts: "js", mts: "js", cts: "js", tsx: "js",
  jsonc: "json", json5: "json", jsonld: "json", yml: "yaml", toml: "yaml", htm: "html",
  vue: "html", svelte: "html", bash: "sh", zsh: "sh", fish: "sh", envrc: "sh", tfvars: "hcl",
};
// Bytes the binary sniff reads from the start of a file.
export const SNIFF_BYTES = 1024;

const base = (path) => path.replace(/^.*\//, "");
const ext = (path) => {
  const name = base(path);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
};

// True when the path's extension or name marks a text file.
export function isTextPath(path) {
  return TEXT_EXT.has(ext(path)) || TEXT_NAMES.has(base(path));
}

// True when the file's first KiB holds a NUL byte, the mark of a binary file.
export function looksBinary(text) {
  return text.slice(0, SNIFF_BYTES).includes("\0");
}

// The editor language for the path; a file without an extension gets plain text.
export function languageOf(path) {
  const name = base(path);
  if (/^(Makefile|.*\.mk)$/.test(name)) return "make";
  if (/^(Dockerfile|Containerfile)$/.test(name)) return "dockerfile";
  if (/^(Gemfile|Rakefile|Brewfile)$/.test(name)) return "ruby";
  if (name === ".envrc") return "sh";
  const e = ext(path);
  return LANGUAGE[e] ?? (e || "text");
}
