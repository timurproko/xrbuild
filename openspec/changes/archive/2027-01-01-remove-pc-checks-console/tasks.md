## 1. Remove the console

- [x] Delete `pc-checks.mjs` and `pc-checks.cmd`, and the `.cmd` line in `.gitattributes`.
- [x] Move the check tests that used the script's options to in-process runs, and drop its command-line parser tests.

## 2. Docs and specs

- [x] Rewrite `docs/pc-checks.md` around Debug Tests, without the command-line steps, options and output folder.
- [x] Update the pc-checks spec to the Debug Tests behaviour.
