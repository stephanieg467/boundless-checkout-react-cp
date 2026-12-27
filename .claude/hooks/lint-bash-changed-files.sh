#!/usr/bin/env bash
# Run with "pre" before a Bash command and "post" after it; lints each code file the command changed via lint-edited-file.sh.
cd -- "${CLAUDE_PROJECT_DIR:-$(dirname -- "${BASH_SOURCE[0]}")/../..}" || exit 1
snapshot=.claude/.bash-lint-snapshot
# Compares with HEAD to catch staged edits without linting every file a branch switch changes.
hashes() {
	local patterns=('*.ts' '*.tsx' 'src/*.js' '*.css')
	{ git diff --name-only -z HEAD -- "${patterns[@]}"; git ls-files -o --exclude-standard -z -- "${patterns[@]}"; } \
		| xargs -0 -r sha1sum 2>/dev/null | sort
}

if [ "$1" = pre ]; then
	hashes > "$snapshot"
	exit 0
fi
[ -f "$snapshot" ] || exit 0

reasons=""
while IFS= read -r file; do
	[ -f "$file" ] || continue
	result=$(jq -n --arg f "$PWD/$file" '{tool_input: {file_path: $f}}' | .claude/hooks/lint-edited-file.sh)
	reason=$(jq -r '.reason // empty' <<< "$result" 2>/dev/null)
	[ -n "$reason" ] && reasons+="$file:"$'\n'"$reason"$'\n'
done < <(comm -13 "$snapshot" <(hashes) | cut -c43-)

[ -z "$reasons" ] && exit 0
jq -n --arg reason "$reasons" '{decision: "block", reason: $reason}'
exit 0
