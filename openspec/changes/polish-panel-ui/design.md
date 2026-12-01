## Decisions

The standalone runtime emits a synchronous `app-runtime-notice` document event. A preview host may supply a removable notice handle; otherwise the runtime keeps its existing standalone fallback. Replacing a notice, entering XR successfully or disposing the runtime removes the current handle.

Only preview HTML receives an early listener. It lazily imports the existing panel toast, retaining removal state while assets load. A shadow root loads the shared design-system stylesheet so app layouts and styles do not change; the shared toast accepts an optional root and existing calls remain unchanged. Shared palette selectors support the shadow host. Preview notices persist until dismissed or cleared. Asset-load failures keep a readable fallback.

Plugins and global Settings share a visible-controls predicate, including the existing exclusion of Debug's shortcut configuration. Real settings, including disabled controls, retain their existing render/save behavior.

Debug uses the manifest chart emoji through the exact glyph/font/tint classes used by Hands, only in the Plugins list and plugin header. Navigation remains plain text aligned with every other page entry; no glyph metadata or rendering is added there. The earlier custom SVG is removed. After rejecting the chart emoji and comparing alternatives, the person selected Part Alternation Mark (U+303D with U+FE0F emoji presentation). It renders as a clear zigzag at 23px list and 38px header sizes under the unchanged Hands tint, verified on the real Plugins page before applying the manifest change. No shared stylesheet is reformatted.

Hands drops the Monitor option, resolution/custom-resolution controls, their small mounting function and the unused scene overlay. The page edit consists only of removing that function/call and correcting its nearby comment; unrelated live controls stay untouched. Reset restores the default hand workspace. Removed preferences are ignored rather than migrated/deleted, and saved profile files keep their existing readers and unknown metadata.

## Verification

Focused unit checks cover notice fallback/delegation/removal and visible-controls decisions. Opt-in isolated browser checks cover early preview notices, real pointer dismissal, replacement/clearing, direct and wrapped previews, style isolation, empty/populated settings and Debug manifest emoji/tint consistency, and legacy Hands preferences/settings after monitor removal. Before/after screenshots remain outside the repository in task evidence.
