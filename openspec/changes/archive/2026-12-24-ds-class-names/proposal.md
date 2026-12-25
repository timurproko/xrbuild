# Rename the design-system class names

## Why

The packaged prerequisite dialog ships the panel's shared stylesheets and view script. Those resources carried about
3,300 `xrb-` class, custom property and data attribute names, and the package check exempted them from the build-tool
marker rule. The exemption is removed, so the names in those resources move to the neutral `ds-` prefix.

## What changes

- Design-system class names, custom properties, data attributes and the `x-xrb-` panel request headers become `ds-`.
- Internal event names and storage keys that follow the same names become `ds-` too.
- File names, launch and runtime protocol names, the app icon and card contract, and native binaries keep their names.
- The prerequisite resource audit re-records its pins with zero marker occurrences.

## Impact

Panel, embedded plugin UIs and panel tooling read the new names together. No user-visible text changes.
