## Context

The branch collects changes made live on a running control panel. Each was small on its own; together they touch the
page, the panel server, the runtime and the native host.

## Goals / Non-Goals

**Goals:** one place for Run settings that every tab and every run path reads; runs and jobs that never surprise the
person (no tab jumps, no refusals that could wait); a per-app cursor that reaches Run, preview, Build and Export alike.

**Non-Goals:** changing the probe that checks packager tools; private apps' own loading sheets (they read the new
`appVersion` themselves).

## Decisions

- **Run pins the tab, not the platform.** A run reads the saved manifest platform, so Run from Build saves the Run
  platform for the run and pins the Build tab; when the run ends, Build's platform is restored. The alternative,
  passing the platform with the run request, would have split the one source of truth for a run's settings.
- **Runs wait for platform saves.** A save in progress queues a later one; Run waits for every save to land so it
  never reads the platform it replaces.
- **Queue rather than refuse.** Runner jobs that conflict queue in order; maintenance that must not overlap (Update,
  desktop setup, cache maintenance) still refuses.
- **Menus use the top layer.** The overlay scrollbars live in a top-layer popover, so menus and dropdown lists are
  raised into the top layer each time they are placed; this keeps their placement and focus.
- **Monotonic mesh progress in the host.** The host owns the single value a package shows; the runtime share comes
  first and the processor's reports map into the rest.
- **`appVersion` from the config file.** The host reads it from its config (`host.json`/`app.json` beside a package,
  or the panel's `--config`), validated on both sides.

## Risks / Trade-offs

- During a run started from Build, the Build tab shows the Run platform's content until the run ends. Accepted: the
  tab stays put, and the content reflects what is running.
- Device behaviour (Station, Headset, a 3D panel display) is covered by unit and browser tests, not by a device run.
