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

## Native capture path (design note for review)

Nothing in this section has been compiled or run: the Windows build lane and the Station comparison run are the first to do so.

- **Surface formats.** The page texture (BGRA or RGBA, shared with the presenter's device) is converted on the render thread by a D3D11 video processor into a pool of six NV12 surfaces (BT.709, limited range). The conversion stays on the GPU: no `Map`, no copy to system memory on the app loop.
- **Encoder.** One hardware H.264 sink writer with a DXGI device manager and converters disabled. Hardware is verified, not assumed: a hardware H.264 encoder must enumerate and the writer's transform must report the hardware URL attribute. Without both, recording is refused with a reason.
- **Lifetimes.** The render thread owns the video processor and takes a surface from the pool. Each surface travels to the encoder inside a tracked sample; the surface returns to the pool only when the encoder releases that sample, so no surface is reused while the encoder reads it. A worker thread owns COM, Media Foundation start-up, the device manager, the probe, the writer, finalization and release; the render thread never waits on any of them. The shared core outlives a detached worker.
- **Admission.** On the worker, before any clip exists, each candidate size (the page size, then for a stereo page the paired preset of 1280 by 720 per eye) is measured with a probe writer into a temporary `.probe` file fed synthetic surfaces: one frame for start-up, then 30 frames whose sample markers give the sustained output rate, which must reach 30 fps. Output cadence is measured, not call latency. The probe file is deleted. A size that fails is skipped; with none left the start is refused with the reason, and neither a clip nor a probe is left. The measurement frames are synthetic, so none of them ever reaches a clip.
- **Cost on the app loop.** When the pool is empty a frame is dropped and counted in the result; the render thread never blocks. The Station comparison logs the page rate with recording off and on for each view.
- **Stop and failure order.** Stop asks the worker to drain the queue, holds the last picture for a still page, finalizes with a bounded wait, then releases surfaces, writer and manager. A writer or device failure sets a flag; the render thread reports it and the clip is kept as a partial one with the reason. The host destructor waits a bounded time and then detaches.
- **Eye export reads the no-readback rule as covering live capture on the app loop**, not the re-encoding of a finished file. Export decodes the finished clip on the CPU in its own short process, keeps one half of every picture and re-encodes it with a software encoder allowed. It checks COM and Media Foundation results, re-reads the negotiated type after each change, uses the negotiated stride and orientation, keeps sample times, applies write backpressure and a deadline, deletes a failed output and never replaces an existing file.
- **What a build lane proves.** A hosted runner without a qualifying GPU proves compile, link and the offline export tests only. The GPU path, hardware admission and the sustained rate are proven only by the Station comparison run on a real machine.
- **Size.** The native product change is about 900 lines against the 600 to 800 estimate: the synthetic admission probe with sustained measurement, the non-blocking start/poll/stop interface, the tracked-sample surface pool and the separately hardened export account for the growth.
