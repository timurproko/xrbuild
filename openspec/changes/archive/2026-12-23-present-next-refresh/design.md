## Context

Sync off keeps the browser's 60 fps timer and a blocking swap chain. The main loop then waits inside `Present(1, 0)`, so paints that CEF has ready wait for the loop, and a copied picture is shown a refresh after the call returns.

## Goals / Non-Goals

**Goals:** present each new page picture at the next refresh; make the check that proves it; leave the default and Sync on untouched.

**Non-goals:** flipping the default (a later change, from the PC log); host-driven page frames with Sync off; any change to tracking.

## Decisions

- **A gate decides, the loop only feeds it.** `present_gate.h` is device-free: it takes the slot signal and the paint count and says when to present. A free slot plus a new paint presents at once; a free slot with no new paint presents the old picture after one refresh; a window that never frees a slot still gets a Present every 100 ms.
- **Sleep on CEF's own request.** With the option on, `CefSettings::external_message_pump` is set and `OnScheduleMessagePumpWork` wakes the loop, so a paint is copied when CEF has it, not at the next slot. With the option off nothing about CEF changes.
- **The option is inert with Sync on.** The host already waits on a waitable swap chain and presents on its own clock there, so `presentOnPaint` requires Sync off and logs which path it took.
- **Per-run launch options through the panel.** The run call takes two booleans that become host arguments for that run, so the check switches Sync and the option without saving settings; the host's `--frame-governor` already wins over saved settings.
- **Repeats are read from the timeline.** Refreshes are counted on the grid of the median gap between DXGI syncs, because the display's own refresh counters read 0 on some displays; a refresh repeats a picture when no new page copy reached it.
