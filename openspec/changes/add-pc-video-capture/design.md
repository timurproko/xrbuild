## Decisions

- The host taps the app texture before display packing, so a clip holds the app's picture and never the monitor. The whole
  side-by-side frame of a stereo app is encoded in one H.264 timeline; its width is a multiple of 4 and no clip is scaled,
  so a page larger than 4096 by 2304 is refused with the reason.
- The bitrate is 0.15 bit per pixel at 30 fps, held between 2 and 40 Mb/s; frames above 30 fps are dropped. A still page
  repeats its last frame at Stop so the clip lasts as long as it was watched.
- Output is fragmented MP4 written as it records. A sidecar written at the start marks an unfinished clip, which the panel
  recovers to its last whole fragment or removes when nothing was written.
- One eye is exported by the native host re-encoding that half of every frame (`--export-eye`, run by the panel as its own short process), so the file holds no coded pixels of the other eye. The panel stages the result in the user's own export folder, streams it, deletes it and cancels the host if the client leaves.
- Recording needs 1 GiB free and ends with a saved clip and a reason when under 256 MiB remains.
- Browser and Headset are unavailable until recording an owned preview viewport and a wearer view are verified there; the
  panel names that reason instead of recording the monitor.
