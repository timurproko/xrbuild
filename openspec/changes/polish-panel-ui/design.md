## Decisions

The standalone runtime emits a synchronous `app-runtime-notice` document event. A preview host may supply a removable notice handle; otherwise the runtime keeps its existing standalone fallback. Replacing a notice, entering XR successfully or disposing the runtime removes the current handle.

Only preview HTML receives an early listener. It lazily imports the existing panel toast, retaining removal state while assets load. A shadow root loads the shared design-system stylesheet so app layouts and styles do not change; the shared toast accepts an optional root and existing calls remain unchanged. Shared palette selectors support the shadow host. Preview notices persist until dismissed or cleared. Asset-load failures keep a readable fallback.

Plugins and global Settings share a visible-controls predicate, including the existing exclusion of Debug's shortcut configuration. Real settings, including disabled controls, retain their existing render/save behavior.

Debug uses one currentColor SVG chart from the shared icon registry at the list, header and menu sizes. The manifest's fallback glyph is also a chart rather than a bug. No shared stylesheet is reformatted.

## Verification

Focused unit checks cover notice fallback/delegation/removal and visible-controls decisions. Opt-in isolated browser checks cover early preview notices, real pointer dismissal, replacement/clearing, direct and wrapped previews, style isolation, empty/populated settings and identical Debug SVGs. Before/after screenshots remain outside the repository in task evidence.
