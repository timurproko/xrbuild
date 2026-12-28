# Design

## Context

Upscale enlarges each eye's reduced scene in one full-screen draw that also runs the post-processing chain and writes the reduced depth.

## Goals / Non-Goals

Add a better enlarging method in WebGL 2. No temporal upscaling and no WebGPU.

## Decisions

- EASU runs as its own draw into a half-float target of the eye's output size, because RCAS needs its neighbours. RCAS is the colour read of the existing last draw, so the post-processing chain, including grain, runs on the sharpened colour and the depth write is unchanged.
- Both passes work on display colour, after tone mapping and the output colour space, the range FSR1 is defined on. Source reads use `texelFetch` with clamped coordinates because WebGL 2 has no gather.
- RCAS attenuation is 0.4 stops, which is the default sharpness of 0.8 in `@pmndrs/upscaler`, so the two agree on the same frames.
- Effects that sample `postInput` at other positions read the enlarged colour before RCAS.
- FSR1 is the default Type. An app that chose Linear keeps it, because Linear differs from the default and is saved explicitly.

## Risks / Trade-offs

FSR1 sharpens the scene's own stair-steps along with its edges. An app that applies Upscale itself and runs only Linear keeps FSR1 disabled in Type while it runs.
