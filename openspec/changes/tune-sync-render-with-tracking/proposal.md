## Why

The frame-rate governor lowers a desktop page's frame rate so hand tracking gets GPU time. It keeps a lower rate whenever tracking runs under a fixed 45 Hz and gains a little from the cut. A tracker that never reaches 45 Hz therefore walks the page down to 20 fps, which makes the app look choppy, and people had no way to tell it where to stop or how much tracking to ask for.

Its switch was also named Adaptive FPS, which does not say what it trades. The Render tab around it had three smaller problems: Upscale stopped at 50%, the item that returns a field to its source was called Clear override, and a run that does not use Upscale showed a "Not used by this app" label that explained nothing a person could act on.

## What Changes

- The governor takes two settings: the lowest render rate it may set (20 to 60 fps, default 30) and the tracking target below which busy tracking counts as pressure (20 to 60 Hz, default 45). It never sets a page limit below the lowest render rate.
- Render shows both as sliders under the switch for Desktop runs. They are saved with the Desktop Run settings, carried into packaged apps and applied live to a running desktop app through the host's existing control channel.
- Adaptive FPS is named Sync render with tracking wherever a person reads it.
- Upscale also offers 40%, 33% and 25% of each eye's output, after 50%.
- Render's dropdowns name the item that returns a field to its source Default. What it does is unchanged.
- Render no longer shows "Not used by this app". The Upscaler field still shows which types a run can use.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: The governor stops at a lowest render rate and measures pressure against a tracking target, both configurable and changeable during a run.
- `control-panel`: Render names the governor Sync render with tracking, shows its two sliders, offers smaller Upscale values, names its return-to-source item Default and drops the unused-Upscale label.
- `app-runtime`: Upscale accepts 40%, 33% and 25%.

## Impact

By default the governor now stops at 30 fps instead of 20 fps. Apps whose tracker relied on 20 fps get slower tracking unless the person lowers the floor. Saved settings, Run presets and packaged configs without the new values use the defaults. A desktop host from before this change ignores the new values in its config and refuses live slider changes, which the panel shows as unavailable.
