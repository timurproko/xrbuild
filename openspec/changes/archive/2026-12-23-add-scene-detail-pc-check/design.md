## Context

`PUT /api/projects/<id>/runtime-settings` with `{ run, appSettings }` changes App settings for the named run only and never saves them. The hand timeline covers the first 60 s of a run, so one run can hold one level's hand delay. The host's status line carries page fps, frame time and hand tracking fps; it carries no GPU load. The Debug Machine card's GPU load is the busiest GPU engine of the adapter, from Windows' GPU Engine counters.

## Decisions

- **One run per level.** The app restarts for High, Medium and Low, each with the hand timeline, and the level is switched right after the start. Each level then has its own 60 s timeline; the hand delay reads its last 30 s, after the level is on and settled, while the app stays at that level until the timeline ends.
- **GPU load from Windows' counters.** The script reads `typeperf "\GPU Engine(*)\Utilization Percentage"` once a second during each hold, sums each engine over processes and takes the busiest, the figure the Debug Machine card shows. Where Windows gives no reading the log says not available.
- **Frame time, not GPU time.** The page reports its median frame time but no GPU time per frame, so the log gives the frame time and says so.
- **Ends early without the setting.** The check reads the app's declared App settings from the panel and stops before starting the app when `sceneDetail` or one of the three levels is missing.

## Risks / Trade-offs

- Hand tracking may not speed up where the page was not the limit; the verdict says "did not speed up" for a change under 0.5 fps.
- The check takes about 6 minutes because the app restarts for each level.
