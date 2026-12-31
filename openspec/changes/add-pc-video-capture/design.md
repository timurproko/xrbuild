## Decisions

- The host taps the app texture before display packing, so a clip holds the app's picture and never the monitor. A page is
  encoded at its own size, the whole side-by-side frame of a stereo app in one timeline (width a multiple of 4). A page past
  the format's size limit (H.264 4096 by 2304, HEVC and AV1 8192 by 4320) is scaled once into the limit, keeping its shape; a
  format that cannot open at that size is refused with the reason. No other scaling is done.
- The bitrate is a fixed number of bits per pixel at 30 fps (H.264 0.15, HEVC 0.10, AV1 0.08), held between 2 and 40 Mb/s;
  frames above 30 fps are dropped. A still page repeats its last frame at Stop so the clip lasts as long as it was watched.
- Encoding uses FFmpeg's libavcodec and libavformat (LGPL shared build, pinned by SHA-256, loaded on first video from DLLs
  beside the host) on the presenter's own D3D11 device: the page is converted to NV12 by the GPU video processor, and
  the encoder reads that texture without a copy to system memory. The encoder follows the adapter's vendor (NVIDIA NVENC,
  AMD AMF, Intel Quick Sync, else Windows Media Foundation with hardware required); a software encoder is never used.
- The format is the Recorder's **Video format** setting (MP4 · H.264, HEVC or AV1; default H.264). Only formats whose
  hardware encoder opened on this PC's GPU are offered; the host probes them once per GPU and driver and the panel keeps the
  answer. A saved format that is no longer offered shows as "(not offered)", and a video start is refused with the reason if
  the format no longer opens.
- Output is fragmented MP4 (one-second fragments) written as it records; HEVC carries the `hvc1` tag and a stereo clip's
  header carries its eye layout.
- **The file decides.** A record is reserved before the host is asked to start. When a clip ends, the panel reads the
  file's whole fragments: one or more keeps it (complete after a normal Stop, else partial with the first reason given),
  none removes it. The host's answer adds only the reason and the drop count; width, length, eye layout and where the last
  whole fragment ends are read from the file. Nothing rewrites the record after the start, and finishing writes the
  record under a name of its own and renames it over the reservation, so two panels finishing one clip leave one identical
  record. A clip whose writer process (id and start time) still runs is never finished by anyone else. The file is not cut:
  the record keeps the playable end, and only that range is served.
- One eye is saved by the panel running the shipped `ffmpeg` with a crop of the chosen half, in the same format, staged in the
  user's own export folder, streamed and deleted, with the byte budget, timeout and stop grace kept.
- Recording needs 1 GiB free and ends with a saved clip and a reason when under 256 MiB remains.
- Browser and Headset are unavailable until recording an owned preview viewport and a wearer view are verified there; the
  panel names that reason instead of recording the monitor.

## Native capture path

- **Surface formats.** The page texture (BGRA or RGBA, shared with the presenter's device) is converted on the render thread by a D3D11 video processor into an NV12 texture (BT.709, limited range) per frame. The driver rejects NV12 array textures with render-target binds, so the frames context makes one texture per frame. No `Map`, no copy to system memory on the app loop.
- **Lifetimes.** The render thread converts and queues (at most six frames); a worker sends frames to the encoder, writes packets, drains and closes the file, and sends the one terminal answer after the encoder and file are released.
- **Cost on the app loop.** When the queue is full a frame is dropped and counted; the render thread never blocks. Debug Tests logs the page rate with recording off and on for each format and view.
- **Stop and failure order.** Stop drains the queue, holds the last picture for a still page, writes the trailer, then releases the encoder and device. An encoder or device failure is reported and the clip is kept as a partial one with the reason.
- **What a build lane proves.** A hosted runner without a qualifying GPU proves compile and link only. The encoders, the formats and the sustained rate are proven on a real GPU: the host tests record every offered format, mono and side by side, and read the files back with the shipped `ffprobe` and `ffmpeg`.
