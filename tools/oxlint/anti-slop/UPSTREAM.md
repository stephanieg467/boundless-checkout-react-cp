# Anti-slop provenance

- Source repository: https://github.com/dmmulroy/anti-slop
- Source path: `skills/install-anti-slop/assets/anti-slop/`
- Installed path: `tools/oxlint/anti-slop/`
- Source commit: unknown; the locally installed skill does not record a commit.
- Copied from: `../.agents/skills/install-anti-slop/assets/anti-slop/` using its bundled `scripts/install.mjs`.
- Skill lock computed hash: `4031728fbe75bdcad6ee3208fd52b5d66e167b056fefee1fa9758e9a6cb9c0c8` (skill identity, not a source revision).
- Pristine asset snapshot SHA-256: `69fa217ad6262822167aeaa4b4cf9d10bddbba0bd9fcb7f83e1807f3707bdca3`.
- Oxlint and `@oxlint/plugins`: both pinned to `1.87.0`.
- Local source deviations: removed the unused `effect/` directory because the project has no direct Effect dependency. The remaining upstream source files are unchanged; added this provenance file and a local `package.json` declaring `"type": "module"` so Node loads the plugin without module-type detection warnings.
- Configuration: all generic rules and `oxc/no-accumulating-spread` enabled as warnings. ESLint remains responsible for existing lint rules.
- Current asset snapshot SHA-256 (excluding this file): `a5684a918f74872f5cd39d057060876b543ee9d3ad889a0398a16266f1c61d61`.

The pristine checksum above records the original installation before removing Effect assets. To verify the current asset checksum, run from this directory:

```sh
find . -type f ! -path './UPSTREAM.md' -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum
```

The nested `vendor/eslint-stylistic/LICENSE` and `vendor/eslint-stylistic/UPSTREAM.md` are preserved and describe that rule's separate license and provenance.
