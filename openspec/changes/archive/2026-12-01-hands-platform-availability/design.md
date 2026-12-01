# Design

## Context

`HandProvider.transport` (`native` | `webxr`) already states where a provider runs. `resolveHandInput(inputs, state, registry, context)` throws 409 when the selected provider's transport differs from the run context. The UI's `inputField` offers Hands on Browser whenever any WebXR provider is available (core WebXR hands always is), even when the Hands selection is a native plugin.

## Decisions

- **One helper, two callers.** `handAvailability(state, registry)` returns `{ native, webxr }`, each `{ available, provider, reason }`, computed from `selectedHandProvider` per context. The server uses it in resolution and returns it in the plugin inventory as `handAvailability`; the UI reads that field instead of re-deriving availability from `handProviders`.
- **Skip, not fail, on Browser only.** For `webxr` context, when the selected provider's transport is not `webxr`, resolution returns the off policy with a `skipped` reason; the run and package paths log it once. Native context keeps the explicit error, because a Desktop run with a Browser-only provider is still a real misconfiguration.
- **Saved input is preserved.** The app's `inputs` keep `hand`; switching the platform back to Desktop restores Hand input without re-selecting it.

## Risks

- A user who expects hands on Browser gets a run without them. Mitigation: the Input field shows why Hands is unavailable for Browser, and the log notice names the provider.
