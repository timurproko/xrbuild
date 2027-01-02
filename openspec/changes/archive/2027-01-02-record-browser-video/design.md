## Design

The launch owns its Chromium process and DevTools pipe. It binds the created target and its run route before recording; the writer checks that binding and stops rather than switching targets. Screencast frames carry their DevTools timestamps into the shipped FFmpeg, which encodes live using a hardware encoder in the selected format. The existing GPU probe determines offered formats. The viewport is aspect-fitted within 1920×1080; for side-by-side stereo the left eye is recorded. The Browser runtime reports the live canvas layout; the slot stays disabled when that report is missing, ambiguous, immersive, or not full-viewport for stereo. A layout or canvas change ends a recording rather than guessing which pixels are one eye. The request explicitly replaces the earlier MediaRecorder method.

The writer uses the existing reservation, single active slot, fragmented MP4, file-decided finalization, viewer and recovery. The panel owns its writer and never stops another process. A bounded input queue counts dropped frames; a still picture is held to preserve real elapsed time. Stop, run end, target navigation or replacement, page closure and panel shutdown end the writer, keeping any playable whole fragments. Unsupported or uncertain ownership and hardware encoder failures give a reason; Gecko remains disabled unless separately proven.

## Validation

Use disposable browser profiles and recording libraries. Hosted CI runs first; after CI, repeat changed coverage three clean times (ten for previously flaky coverage), measure the built writer against a real project app, and compare the built UI with the approved prototype and shared viewer, naming differences.
