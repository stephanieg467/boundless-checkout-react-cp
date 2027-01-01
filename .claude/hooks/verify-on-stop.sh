#!/usr/bin/env bash
# Lints and verifies the working tree whenever it differs from the last one that passed, whichever tool changed it.
# Sends the agent back once, then reports a persistent failure without rerunning it until the tree changes.
input=$(jq -c '.') || exit 1
stop_hook_active=$(jq -r '.stop_hook_active // false' <<< "$input")
project_dir=${CLAUDE_PROJECT_DIR:-$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)}
cd -- "$project_dir" || exit 1

# Mid-merge or mid-rebase, the working tree is full of other people's changes.
for name in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
	[ -e "$(git rev-parse --git-path "$name")" ] && exit 0
done

state=.claude/.verified-tree
failed=.claude/.failed-tree
fingerprint() {
	{ git rev-parse HEAD; git diff --no-ext-diff --binary HEAD; git ls-files --others --exclude-standard -z | xargs -0 -r sha1sum 2>/dev/null; } | sha1sum
}
tree=$(fingerprint)
[ "$(cat "$state" 2>/dev/null)" = "$tree" ] && exit 0
if [ "$(head -n 1 "$failed" 2>/dev/null)" = "$tree" ]; then
	tail -n +2 "$failed"
	exit 0
fi
export NO_COLOR=1 FORCE_COLOR=0

pass() {
	# Files that changed during the checks were not all verified, so the next Stop must check them.
	[ "$(fingerprint)" = "$tree" ] && echo "$tree" > "$state"
	rm -f "$failed"
	exit 0
}
fail() {
	message=$(printf '%s\n%s\n' "$1" "$(printf '%s\n' "$2" | grep -v 'pmg: ' | tail -40)")
	if [ "$stop_hook_active" = true ]; then
		{
			echo "$tree"
			jq -n --arg message "Automatic retry limit reached. Verification still failed. To rerun it without changing a file, delete $failed.
$message" \
				'{systemMessage: $message}'
		} > "$failed"
		tail -n +2 "$failed"
	else
		jq -n --arg reason "$message" '{decision: "block", reason: $reason}'
	fi
	exit 0
}

base=$(git merge-base origin/master HEAD 2>&1) || fail "Cannot find the merge base with origin/master:" "$base"
# Includes deleted files, which cannot be linted but can still break the type check or tests.
mapfile -d '' -t changed < <({ git diff --no-ext-diff --no-renames --name-only -z "$base"; git ls-files --others --exclude-standard -z; } \
	| sort -zu | grep -zE '\.(ts|tsx|mts|cts|js|css)$')
[ "${#changed[@]}" -eq 0 ] && pass

scripts=()
for file in "${changed[@]}"; do
	[ -f "$file" ] || continue
	case "$file" in src/*.ts|src/*.tsx|src/*.js) scripts+=("$file") ;; esac
done

out=$(.claude/hooks/lint-edited-file.sh "${scripts[@]}" 2>&1) || fail "Lint failed (.claude/hooks/lint-edited-file.sh):" "$out"

out=$(npm run -s verify 2>&1) || fail "Type check failed (npm run verify):" "$out"

# The audit script runs the full test suite first, sending its output to stderr. Only the audit writes to stdout.
errors=$(mktemp) || exit 1
trap 'rm -f -- "$errors"' EXIT
if ! out=$(npm run -s fallow:audit:ci 2> "$errors"); then
	[ -n "$out" ] || fail "Tests failed before the Fallow audit could report (npm run fallow:audit:ci):" "$(<"$errors")"
	fail "Fallow audit found introduced issues:" \
		"$(echo "$out" | jq -ec '.. | objects | select(.rule? and (.details.introduced? == true or .introduced? == true)) | del(.actions)' 2>/dev/null || echo "$out")"
fi

if [ "${#scripts[@]}" -gt 0 ]; then
	out=$(npx --no-install vitest related --run "${scripts[@]}" 2>&1) || fail "Vitest failed for tests related to changed files:" "$out"
fi
pass
