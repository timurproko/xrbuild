# Design

## Context

The debug module change defines topics, watch state and generic cards. The host is a Windows process that already knows its window, display provider and input provider. The SDK holds the three.js renderer privately and renders one or two eye passes per frame; nothing reads the renderer's counters today. The host runs in packages without the panel, so machine values must come from the host, not the panel server.

## Goals / Non-Goals

**Goals:** system-wide load figures that match what the operating system's task manager shows; no sampling while unwatched; a missing counter never breaks the card.

**Non-Goals:** per-process or per-thread figures; vendor-specific GPU libraries; changing renderer behaviour.

## Decisions

### 1. Machine topic sampled by the host

`core.machine` is a `metrics` topic with `cpu` (percent), `gpu` (percent), `memoryUsed` and `memoryTotal`, `videoMemoryUsed` and `videoMemoryTotal` (bytes). The host samples once a second on its own timer, only while the topic is watched: CPU from system idle and busy times, memory from the system memory status, GPU load and video memory from the operating system's GPU performance counters for the adapter the host renders on. No vendor SDK is used. The first CPU and GPU values after watching starts need two samples, so they appear after one second.

A counter that cannot be opened or read is omitted from the values; the card shows that field as unavailable and the others keep updating. The failure is logged once.

### 2. System record

`core.system` is a `record` topic declared and sent once after start and replayed to late clients: screen resolution and refresh rate, window size, GPU name, CPU name and logical core count, total memory, operating system version, display provider and current view, input provider. Provider names are the neutral provider titles the panel already shows.

### 3. Renderer topic from the SDK

`core.renderer` is a `metrics` topic with `calls`, `triangles`, `geometries`, `textures`, `programs`, `eyeWidth` and `eyeHeight`. While it is watched, the SDK reads the renderer's counters after each eye pass and sums per-frame calls and triangles across passes, so a stereo frame reports both eyes. The SDK does not change the app's counter reset setting; when the app has disabled automatic reset, the SDK reports the difference since its previous read. Values are sent four times a second with the frame topic.

### 4. Cards and presets

The machine card is a specialised card built from the shared chart library's `meter` and `graph` primitives: four meters (CPU, GPU, memory, video memory) with a bar, the value, the total, and a shared short history. System and renderer use the generic record and metrics cards. Built-in Performance becomes frame, session, machine, renderer, system; Everything adds cameras. Presets a person has already edited are not changed; Reset to defaults applies the new built-ins.

## Risks / Trade-offs

- GPU counters report the whole adapter, not this app: stated in the card's hint, and what the reference debug view also showed.
- Counter names vary by system language: counters are opened by index or language-neutral path, and a failure degrades to an unavailable field.
- Reading renderer counters every pass adds work: a few integer reads, only while watched.

## Migration Plan

None. New topics appear in the library after the host and plugin are rebuilt.
