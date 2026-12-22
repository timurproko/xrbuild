## Decisions

- The renderer is chosen by the `renderer` option of `mountApp` and `createApp`; three/webgpu loads on demand, so apps on `WebGLRenderer` download nothing new.
- The Runtime waits for `init()` before drawing; the same wait loads the per-eye background factory, so every route that hands it a `WebGPURenderer` gets it.
- WebGPU's clears cover the whole canvas and `clearDepth()` cannot run inside a render pass, so hands, cursor, the close dialog and apps' own over-scene objects draw as later layers with depth cleared between them (`addDrawLayer`).
- A headset browser (no PC host, an immersive session on offer) uses three's WebGL 2 backend; cropping and hand layers there are a separate follow-up.
- Kit glass edge and frost and the anti-aliasing, ambient occlusion and Upscale passes are skipped on WebGPU until their own changes land; the panel reports them as not used.
