# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds.

The maintainer integration decision accepts these scenarios:
- `pnpm fetch-deps` writes `cef/`, `nlohmann/` and its `.downloads/` cache under the git-ignored `.cache/native-deps/`, never `third_party/`.
- CMake defaults, the panel's host build, plugin catalog and developer fallback, worktree linking and CI read `.cache/native-deps/` through `coreNativeDepsDir`.
- Existing untracked `third_party/` dependency entries are renamed into `.cache/native-deps/`, old junctions are recreated as links, and nothing is deleted or downloaded again.
- An entry present in both places is left untouched with one warning, and tracked `third_party/` files are never moved.
- Workspace plugins keep the workspace's own `third_party/` and Desktop setup generations under `build/native-deps/` are unchanged.

```openspec-delivery
{
  "version": 3,
  "repository": "timurproko/xrbuild",
  "change": "native-deps-cache",
  "sourcePr": 174,
  "archive": "openspec/changes/archive/2026-12-09-native-deps-cache/",
  "acceptanceManifest": "openspec/changes/archive/2026-12-09-native-deps-cache/acceptance.md",
  "finalizedDate": "2026-12-09",
  "specBaseSha": "afb1fb173e99dcb88cf236c7eb045f3b5ce847f3",
  "acceptanceScenarios": [
    "`pnpm fetch-deps` writes `cef/`, `nlohmann/` and its `.downloads/` cache under the git-ignored `.cache/native-deps/`, never `third_party/`.",
    "CMake defaults, the panel's host build, plugin catalog and developer fallback, worktree linking and CI read `.cache/native-deps/` through `coreNativeDepsDir`.",
    "Existing untracked `third_party/` dependency entries are renamed into `.cache/native-deps/`, old junctions are recreated as links, and nothing is deleted or downloaded again.",
    "An entry present in both places is left untouched with one warning, and tracked `third_party/` files are never moved.",
    "Workspace plugins keep the workspace's own `third_party/` and Desktop setup generations under `build/native-deps/` are unchanged."
  ],
  "archiveDigest": "a18424a2b75b1c51cffed1405835f1844f26cafd4f2318db000f6b140f744104",
  "specDigest": "f15b8b4f557d529a755be67cc3bcdd75d285af35b2d16ed439385f5790a7c54d",
  "tasksDigest": "73043efff6499b38c204148202ba099612d8d896397566778c5ef6d31a4e3eaf",
  "evidenceDigest": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "knownGaps": []
}
```
