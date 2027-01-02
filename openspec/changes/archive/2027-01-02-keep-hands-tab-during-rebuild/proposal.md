## Why

While plugins rebuild, the hand availability read meanwhile can lack the tracker being rebuilt. On a platform where the tracker does not run, such as Browser with a native-only tracker, that read no longer says so: the Hands tab appeared for the length of the rebuild and Input turned to Refreshing with Hands checked, although neither had changed. On Desktop the Hands tab already stayed. The Hands tab's preset status, read apart from the plugin list, turned to a red Unavailable while the preset's hand mesh plugin was being rebuilt.

## What Changes

- While a Rebuild or Update runs, and until the plugins are read again after it, the Apps page shows or leaves out the Hands tab as the plugins read before the rebuild decided.
- Input reads Refreshing during a rebuild only for a saved Hands that the plugins read before the rebuild listed; a Hands hidden before the rebuild too stays hidden, with Input enabled.
- While a Rebuild or Update runs, a preset status that finds the hand mesh plugin missing reads Refreshing, unless it did before the rebuild too.
- Browser tests cover the Hands tab, Input and the Hands page's Skeleton provider during a rebuild.

## Capabilities

### Modified Capabilities

- `control-panel`: The Hands tab and Input keep what the plugins read before a rebuild showed, and the Hands preset status reads Refreshing rather than Unavailable.

## Impact

The Apps page's Hands tab, its preset status and the Input dropdown; no server change. The repair scope is approved by the task request.
