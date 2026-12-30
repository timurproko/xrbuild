# Design

## Context

three.js makes a session's layer and its render target only in `WebXRManager.setSession`. It reads the framebuffer scale and the context's multisampling there, and refuses a new scale while presenting. WebXR itself lets an open session replace its layer through `updateRenderState`, which takes effect at the next frame.

## Decisions

- `XrLayerBinding` (runtime `xr-layer.ts`) owns the session's layer. At start it sets the scale and calls `setSession`. On a live change it calls `setSession` again with the same session, which makes a new layer and render target and hands them to the session. Around that call it restores the render target three.js treats as the page's own, keeps the reference space, sets the current Foveation first so the new layer draws with it, and silences the `sessionstart` three.js dispatches again and its two warnings about changing size while presenting.
- Multisampling that differs from the context's: on the projection layer path the new XR render target gets `samples` 4 or 0 the first time three.js hands it the layer's textures. On the base layer path the `XRWebGLLayer` constructor is wrapped for that one call so its `antialias` follows the choice.
- The old projection target first gives back the layer's textures, then frees three.js's own framebuffers and multisample buffers; the old projection layer is destroyed once the session no longer lists it. A base layer target owns no buffers of its own.
- Changes are single-flight with the latest values winning. The session end waits for a layer still being made. A failed remake keeps the old layer and logs a warning.
- The readback waits while a layer is being made and reports the layer's own scale and, where it is known, whether it multisamples (`layerAntialias`).
- The panel holds Refreshing on the one changed control until the readback's chosen value matches, the run changes, or 10 seconds pass, for apps built with an older runtime that never report.

## Risks

- The remake relies on three.js 0.188 internals: `setSession` being callable again for the same session, `setRenderTargetTextures` running before a new target is set up, and the exact warning texts. A three.js update that changes them needs the browser test that runs both layer paths in a real WebGL2 context.
- No real headset was attached while this was built; the Headset Render variants check's last part is the check on a Quest.
