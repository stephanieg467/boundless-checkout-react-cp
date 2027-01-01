#!/usr/bin/env bash
# Reports lint problems without changing files. Called by verify-on-stop.sh with the code files changed on the branch.
# Only Oxlint is limited to those files, because unchanged ones still have warnings that --deny-warnings would block.
set -o pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." || exit 1
export NO_COLOR=1 FORCE_COLOR=0
root=$(pwd -P)
index=$(mktemp) || exit 1
trap 'rm -f -- "$index"' EXIT

# Prints path:line for each line added since the merge base with origin/master.
# Untracked files go in a throwaway index, so Git sees a moved file as a rename rather than as new lines.
added_lines() {
	local base
	base=$(git merge-base origin/master HEAD) || return 1
	cp -- "$(git rev-parse --git-path index)" "$index" || return 1
	export GIT_INDEX_FILE=$index
	git add -N . || return 1
	git -c core.quotePath=false diff --no-ext-diff --no-textconv --no-color -M -U0 --dst-prefix="$root/" "$base" | awk '
		/^\+\+\+ / { path = substr($0, 5); sub(/\t$/, "", path) }
		/^@@ / {
			count = split($3, range, /[+,]/) > 2 ? range[3] : 1
			for (i = 0; i < count; i++) print path ":" (range[2] + i)
		}'
}

failed=0
added=$(added_lines) || { echo 'Cannot list the lines added since origin/master.'; failed=1; }

# ESLint exits 1 both for problems and for some crashes, so a missing report is what marks a crash.
report=$(node_modules/.bin/eslint -f json ./src/)
problems=$(jq -rn --rawfile added <(printf '%s' "$added") '
	INDEX($added / "\n" | .[]; .) as $added
	| input[] | .filePath as $path | .messages[]
	| select(.severity == 2 or (.ruleId == "@typescript-eslint/no-explicit-any" and $added["\($path):\(.line)"]))
	| "\($path):\(.line):\(.column)  \(.message)  \(.ruleId // "")"' <<< "$report") || problems='ESLint failed to run.'
[ -z "$problems" ] || { printf '%s\n' "$problems"; failed=1; }

[ "$#" -eq 0 ] || node_modules/.bin/oxlint --deny-warnings --format=unix "$@" || failed=1
node_modules/.bin/stylelint '**/*.css' --ignore-path .gitignore --allow-empty-input || failed=1
exit "$failed"
