## Context

Run currently marks shipped rows read-only. The shared menu interprets that as both "exclude from Save to" and "offer only Duplicate". The Run store separately supplies shipped presets from the core, stores user presets and menu order in the workspace, and copies a preset into an app's working values on Apply. Workspace Update preserves the panel-owned `config/` directory.

## Goals / Non-Goals

- Allow a deliberate overwrite of any named Run preset, and preserve the existing new-preset path.
- Keep the same identity, name and order for an overridden shipped row and make its shipped values recoverable.
- Keep the shipped controller schema store, app manifests and the settings of other apps unchanged. Do not turn copied app settings into live references to the preset library.

## Decisions

- Store only the replacement values in the existing revisioned workspace Run library, keyed by platform and shipped preset id. Keep the shipped row as the source of its display name and identity. Existing workspace files without overrides continue to read as before.
- Resolve the workspace version, if present, wherever the Run library lists, matches, duplicates or applies the preset. The existing Apply path copies its effective values to the app; already copied settings stay put until a person applies another choice. Use the existing revision checks to refuse edits or Applies against a changed library.
- Separate save eligibility from rename/delete protection in the shared preset UI. Save to uses the ordered list, with Custom excluded because it is working settings, not a named record. A shipped row cannot be renamed or removed. When it has a workspace version, its existing right-click menu offers **Restore shipped preset** in place of Delete; that action removes only the workspace version. The block's **Reset to defaults** continues to reset app settings, not library entries.
- Check the real Chrome flow and the store at their respective boundaries. The browser owns menu order, writing Default, reloading, applying and restoring through the existing controls. The store owns revision and file integrity. Run the changed tests in hosted CI first, then repeat the previously flaky Controllers browser test for ten clean rounds. Update already protects the workspace location; do not touch the live workspace or run an actual Update to validate this fix.

## Risks / Trade-offs

- The unchanged preset name no longer implies shipped values. The row action provides a way back without losing its place; applying the restored preset is a separate choice, so restoring the library cannot overwrite an app's current edits.
- A stale menu could otherwise apply a different version of the same preset id. Keep the accepted library revision part of Apply and recovery.
