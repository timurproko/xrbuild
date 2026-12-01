## 1. Browser preview runtime toasts

- [x] 1.1 Delegate preview runtime notices to the existing shared toast without coupling standalone apps to panel code.
- [x] 1.2 Preserve replacement, dismissal and removal while isolating shared styles from app content.
- [x] 1.3 Add focused runtime/preview regression coverage and capture before/after evidence.

## 2. Empty plugin Settings

- [x] 2.1 Omit Settings when no renderable controls exist, retaining populated settings and save behavior.
- [x] 2.2 Cover empty, shortcut-only, conditional and populated settings and capture before/after evidence.

## 3. Debug zigzag emoji

- [x] 3.1 Use the chosen Part Alternation Mark emoji through the same glyph path as Hands in the Plugins list/header only, removing the unused custom SVG and retaining plain-text navigation.
- [x] 3.2 Confirm the chosen emoji survives normal tint at 23px/38px on the real Plugins page, retain comparison/final screenshots, and cover its codepoints, sizes and navigation alignment.

## 4. Hands without Monitor

- [x] 4.1 Remove Monitor/resolution controls and their unused overlay code with localized Hands page edits.
- [x] 4.2 Cover legacy preference/file compatibility and remaining View controls, and capture before/after evidence.
