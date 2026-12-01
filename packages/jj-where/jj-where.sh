#!/usr/bin/env bash
# Where the work in a jj repository stands, as key=value lines for a prompt
# or status line to render:
#
#   repo      name of the repository; a secondary workspace reports the
#             repository of its main checkout
#   path      <repo> plus the directory below the workspace root
#   bookmark  nearest bookmark on @ or its ancestors
#   ahead     commits above that bookmark, @ included
#   remote    ⇡n / ⇣n against the tracked remote, both when diverged, empty
#             when in sync, ○ when the bookmark has never been pushed
#   changes   files changed in @, as ~modified +added -removed >renamed
#   parent    subject line of @-
#
# Prints nothing and exits 1 outside a jj repository. Reads the state the
# last jj command recorded and never snapshots the working copy, so a prompt
# can call it on every render.
#
# Usage: jj-where [dir]
set -u

dir=${1:-$PWD}
root=$(cd "$dir" 2>/dev/null && pwd -P) || exit 1
while [ ! -e "$root/.jj" ]; do
    [ "$root" = / ] && exit 1
    root=$(dirname "$root")
done

# A secondary workspace keeps the path of the main repository's .jj/repo in a
# file; the main checkout has the directory itself.
repo=$root
if [ -f "$root/.jj/repo" ]; then
    store=$(<"$root/.jj/repo")
    [[ "$store" = /* ]] || store="$root/.jj/$store"
    repo=$(dirname "$(dirname "$(realpath -m "$store")")")
fi
name=$(basename "$repo")
cwd=$(cd "$dir" && pwd -P)
echo "repo=$name"
echo "path=$name${cwd#"$root"}"

jj=(jj -R "$root" --ignore-working-copy --color never)
base='heads(::@ & bookmarks())'

# The bookmark's refs. A remote ref counts its own commits as "ahead", so its
# behind count is what the local bookmark has unpushed.
refs=$("${jj[@]}" bookmark list -a -r "$base" \
    -T 'name ++ " " ++ if(remote, if(remote != "git" && tracked, tracking_behind_count.exact() ++ " " ++ tracking_ahead_count.exact(), "-"), "local") ++ "\n"' 2>/dev/null || true)
bookmark=${refs%%$'\n'*}
bookmark=${bookmark%% *}

# One pass over @, @- and the commits above the bookmark. Without a bookmark
# the range would reach back to the root, so it is left out.
revs='@ | @-'
[ -n "$bookmark" ] && revs="$revs | $base..@"
ahead=0 parent="" changes=""
while IFS= read -r line; do
    [[ "$line" = +* ]] && ahead=$((ahead + 1))
    line=${line#+}
    case "$line" in
        @-*) parent=${line#@-} ;;
        @\ *) changes=${line#@ } ;;
    esac
done < <("${jj[@]}" log --no-graph -r "$revs" -T '
    if(self.contained_in("'"$base"'..@"), "+")
    ++ if(self.contained_in("@-"), "@-" ++ description.first_line())
    ++ if(self.contained_in("@"), "@ " ++ self.diff().files().map(|f| f.status()).join(" "))
    ++ "\n"' 2>/dev/null)

if [ -n "$bookmark" ]; then
    echo "bookmark=$bookmark"
    echo "ahead=$ahead"
    counts=$(grep -m1 -E "^$(printf '%s' "$bookmark" | sed 's/[]\.[*^$/]/\\&/g') [0-9]+ [0-9]+$" <<<"$refs" || true)
    if [ -z "$counts" ]; then
        echo "remote=○"
    else
        read -r _ up down <<<"$counts"
        remote=""
        [ "$up" -gt 0 ] && remote="⇡$up"
        [ "$down" -gt 0 ] && remote="$remote⇣$down"
        echo "remote=$remote"
    fi
fi

# jj's file statuses: modified, added, removed, copied, renamed.
declare -A n=()
for s in $changes; do n[$s]=$(( ${n[$s]:-0} + 1 )); done
summary=""
[ -n "${n[modified]:-}" ] && summary="$summary ~${n[modified]}"
[ -n "${n[added]:-}${n[copied]:-}" ] && summary="$summary +$(( ${n[added]:-0} + ${n[copied]:-0} ))"
[ -n "${n[removed]:-}" ] && summary="$summary -${n[removed]}"
[ -n "${n[renamed]:-}" ] && summary="$summary >${n[renamed]}"
echo "changes=${summary# }"
echo "parent=$parent"
