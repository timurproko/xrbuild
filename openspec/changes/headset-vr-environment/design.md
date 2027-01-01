# Design

- The runtime owns drawing (`xr-environment.ts`): a Color clears behind content in both eyes. The app's own `scene.background` wins, `xr.passthroughBackground:false` opts out, no `scene.environment` or lights change. The headset photo reuses the backdrop the wearer saw.
- Saved intent is `headset.general.environment {color?}`; absent means the app's own background. A `view` or `preset` an older test build saved is ignored, so that app reads as Color. The panel stamps it with the headset inputs for a VR delivery and for every live Run (an MR Run can switch to VR), never for a fixed MR delivery.
- A live change travels the existing runtime-settings channel with a request id, the page's document and a send order. The panel refuses it for MR intent, a stale order or another page; the runtime draws it on the next frame that owns the background and reports `environment:<id>:ok`, and the panel keeps the last confirmed color while the control shows Refreshing. A switch to MR drops an unconfirmed request.
- Build's copy of the control stays locked while the app runs; only Display edits live.
- The prototype's preview data is a layout reference only, never a shipped default.
