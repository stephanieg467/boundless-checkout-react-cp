#!/usr/bin/env bash
# JSON feedback works in both Claude Code and pi-hooks.
input=$(jq -c '.') || exit 1
project_dir=${CLAUDE_PROJECT_DIR:-$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)}
cd -- "$project_dir" || exit 1
export NO_COLOR=1 FORCE_COLOR=0
project_dir=$(pwd -P)
file=$(jq -r '.tool_input.file_path // .tool_input.path // empty' <<< "$input")
[ -n "$file" ] || exit 0
file=${file#@}
case "$file" in '~'|'~/'*) file="$HOME${file:1}" ;; esac
cwd=$(jq -r '.cwd // empty' <<< "$input")
case "$file" in /*) ;; *) file="${cwd:-$project_dir}/$file" ;; esac
[ -f "$file" ] || exit 0
file=$(realpath -- "$file") || exit 1
case "$file" in "$project_dir"/*) ;; *) exit 0 ;; esac

# Line numbers added since HEAD; every line counts as added in an untracked file.
added_lines() {
	if git ls-files --error-unmatch -- "$1" >/dev/null 2>&1; then
		git diff -U0 HEAD -- "$1" | sed -nE 's/^@@ -[0-9,]+ \+([0-9]+)(,([0-9]+))? @@.*/\1 \3/p' \
			| while read -r start count; do seq "$start" $((start + ${count:-1} - 1)); done
	else
		seq 1 "$(awk 'END {print NR}' "$1")"
	fi
}

# Blocks on ESLint errors, and on `any` only in added lines so existing ones don't block unrelated edits.
eslint_errors() {
	local report
	report=$(npx eslint -f json --no-warn-ignored "$1" 2>/dev/null)
	jq -e . <<< "$report" >/dev/null 2>&1 || { echo "ESLint failed to run on $1"; return; }
	jq -r --argjson added "$(added_lines "$1" | jq -s .)" '
		.[] | .filePath as $path | .messages[]
		| select(.severity == 2 or (.ruleId == "@typescript-eslint/no-explicit-any" and (.line as $line | $added | any(. == $line))))
		| "\($path):\(.line):\(.column)  \(.message)  \(.ruleId // "")"' <<< "$report"
}

case "$file" in
	*.ts|*.tsx|"$project_dir"/src/*.js)
		npx eslint --fix --no-warn-ignored "$file" >/dev/null 2>&1
		out=$(eslint_errors "$file")
		[ -z "$out" ]
		eslint_status=$?
		# Anti-slop rules are warnings, so deny them; stderr only carries Node's module-type notice.
		oxlint_out=$(npx oxlint --deny-warnings "$file" 2>/dev/null)
		oxlint_status=$?
		out=$(printf '%s\n%s' "$out" "$oxlint_out")
		(( eslint_status == 0 && oxlint_status == 0 )) ;;
	*.scss)
		npx stylelint --fix "$file" >/dev/null 2>&1
		out=$(npx stylelint "$file" 2>&1) ;;
	*) exit 0 ;;
esac

[ $? -eq 0 ] && exit 0
jq -n --arg reason "$(printf '%s\n' "$out" | grep -v 'pmg: ')" '{decision: "block", reason: $reason}'
exit 0
