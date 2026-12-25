## Context

The next-refresh present arrived behind `--present-next-refresh=on`, off by default, so that check 10 could compare it with the blocking Present before anyone relied on it. On the PC with cameras it met its present-to-sync bar (16.5 ms against 17) and lost nothing measured; sample to sync fell 11.6 ms against a 15 ms bar, because a copied picture now waits about 4 ms for the slot that opens at a refresh. The maintainer chose to make it the default with that result.

## Goals / Non-Goals

**Goals:** the next-refresh present for every hand run with Sync off, the blocking Present one launch option away, and check 10 still able to measure both.

**Non-goals:** changing where the path applies (Sync on, no hand input, the hidden renderer and icon renders stay as they are); timing page frames to the display refresh; a saved setting for the present path.

## Decisions

- **The host owns the default.** `HostArgs::presentNextRefresh` starts true and `--present-next-refresh=off`, `=0` or `=false` turns it off, like `--frame-governor`. A Run from the panel and a packaged app both start the host without the option, so both get the default with one change.
- **One device-free choice.** `presentgate::Path` holds the option, Sync at launch, the hand input, the hidden renderer and the icon render, and answers whether the swap chain is made waitable, whether the loop presents on paint and what the start line says. `main.cpp` only feeds it, and `frame-governor-tests` checks every branch without a device.
- **The panel says off out loud.** `hostLaunchArgs` passes `--present-next-refresh=off` for false and `=on` for true, and nothing when absent. Saying `on` keeps the check correct against a host from before this change.
- **The start line keeps its prefix.** Check 10 reads `present at the next display refresh` to tell whether the host took the path; the off line names `--present-next-refresh=off` and never contains that phrase.

## Risks / Trade-offs

- One PC measured, in overlay presentation. A composed window or another display may gain less; `--present-next-refresh=off` is the way back for one run, and the 5 s presentation mode line shows which case a log is.
- Copy to present rises by about 4 ms, which is part of why sample to sync fell less than present to sync.
