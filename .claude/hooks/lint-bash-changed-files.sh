#!/usr/bin/env bash
# Run with "pre" before a Bash command and "post" after it; lints each code file the command changed via lint-edited-file.sh.
cd -- "${CLAUDE_PROJECT_DIR:-$(dirname -- "${BASH_SOURCE[0]}")/../..}" || exit 1
# One snapshot per tool call, since calls can overlap; hashed because pi-hooks sends a file path as session_id.
call=$({ pwd -P; jq -r '.session_id, .tool_use_id'; } 2>/dev/null | sha1sum | cut -c-40)
snapshot=${TMPDIR:-/tmp}/bash-lint-snapshot-$call
patterns=('*.ts' '*.tsx' 'src/*.js' '*.css')
hashes() { xargs -0 -r sha1sum 2>/dev/null | sort -u; }

if [ "$1" = pre ]; then
	{ git reflog | wc -l; git ls-files -co --exclude-standard -z -- "${patterns[@]}" | hashes; } > "$snapshot"
	exit 0
fi
[ -f "$snapshot" ] || exit 0

# Reflog order, not timestamps, distinguishes this call's commits from imported history.
moves=$(git reflog --format='%H%x09%P%x09%gs' | tac | tail -n "+$(head -1 "$snapshot")")
# Amendments must be compared with the replaced commit, not its parent.
commits=$(awk -F'\t' 'NR > 1 && $3 ~ /^commit/ { print $1, ($3 ~ /^commit \(amend\):/ ? prev : "") } { prev = $1 }' <<< "$moves")
# Lists only edited or newly committed files, so a branch switch doesn't lint every file it changes.
candidates() {
	git diff --name-only -z HEAD -- "${patterns[@]}"
	git ls-files -o --exclude-standard -z -- "${patterns[@]}"
	[ -z "$commits" ] || git diff-tree --stdin -r --cc --name-only -z --no-commit-id -- "${patterns[@]}" <<< "$commits"
}
# New commits inherit their old baselines, so committing cannot hide a new `any`.
# Resets may keep the old files; the reflog doesn't distinguish soft from hard.
export LINT_BASES=$(awk -F'\t' '
	function origins(sha) { return sha in made ? made[sha] : sha }
	function include(sha, refs, count, i) {
		count = split(origins(sha), refs, " ")
		for (i = 1; i <= count; i++)
			if (!index(" " bases " ", " " refs[i] " ")) bases = bases " " refs[i]
	}
	NR == 1 { bases = prev = $1 }
	$1 == prev { next }
	{ prev = $1 }
	$3 ~ /^checkout:/ { bases = origins($1); next }
	$3 ~ /^reset:|^(merge|pull).*: Fast-forward$|^(rebase|pull).* \(start\): checkout / { include($1); next }
	{
		count = split($2, parents, " ")
		for (i = 2; i <= count; i++) include(parents[i])
		made[$1] = bases
	}
	END { print bases }' <<< "$moves")

reasons=""
while IFS= read -r file; do
	[ -f "$file" ] || continue
	result=$(jq -n --arg f "$PWD/$file" '{tool_input: {file_path: $f}}' | .claude/hooks/lint-edited-file.sh)
	reason=$(jq -r '.reason // empty' <<< "$result" 2>/dev/null)
	[ -n "$reason" ] && reasons+="$file:"$'\n'"$reason"$'\n'
done < <(comm -13 <(tail -n +2 "$snapshot") <(candidates | hashes) | cut -c43-)
rm -f -- "$snapshot"

[ -z "$reasons" ] && exit 0
jq -n --arg reason "$reasons" '{decision: "block", reason: $reason}'
exit 0
