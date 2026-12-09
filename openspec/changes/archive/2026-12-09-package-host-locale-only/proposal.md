## Why

Station agents install each app version by hard-linking its files to one cached copy per distinct file. Chromium ships
55 locales with gendered variants, and 165 of those variants are the same 18-byte file, so every installed version adds
165 links to one cached file. Windows allows 1024 links per file: after six versions the next install fails with
"Can't create symb link" and the app never starts.

## What Changes

- Packages ship only the locale the native host pins (`en-US`) and its gendered variants: 4 locale files instead of
  about 220, and 3 links per version to the shared placeholder instead of 165.
- A test keeps the shipped locale and the host's locale setting in agreement.

## Capabilities

### New Capabilities

### Modified Capabilities

- `build-pipeline`: packaged host runtime locales.

## Impact

`packages/control-panel/src/package-content.ts` (host runtime inventory), used by package staging and the portable
host verification. Development runs are unchanged.
