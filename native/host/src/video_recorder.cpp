#include "video_recorder.h"

#include <windows.h>
#include <d3d11.h>
#include <d3d11_4.h>
#include <dxgi.h>
#include <wrl/client.h>

extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/error.h>
#include <libavutil/hwcontext.h>
#include <libavutil/hwcontext_d3d11va.h>
#include <libavutil/opt.h>
}

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstring>
#include <deque>
#include <mutex>
#include <thread>

#include "log.h"

#pragma comment(lib, "d3d11.lib")

using Microsoft::WRL::ComPtr;

#ifndef XRB_FFMPEG_DLLS
#define XRB_FFMPEG_DLLS L"avcodec.dll", L"avformat.dll", L"avutil.dll"
#endif

namespace videorec {

namespace {

using Clock = std::chrono::steady_clock;
constexpr size_t kQueueLimit = 6;  // converted frames waiting for the worker; one past it is a dropped frame
constexpr int kExitWaitMs = 5000;
constexpr int kProbeWidth = 1280, kProbeHeight = 720;

std::string hex(HRESULT hr) {
  char text[16];
  snprintf(text, sizeof text, "0x%08lx", static_cast<unsigned long>(hr));
  return text;
}

std::string pixels(Size size) { return std::to_string(size.width) + " x " + std::to_string(size.height); }

std::string avText(int code) {
  char text[128];
  av_strerror(code, text, sizeof text);
  return std::string(text) + " (" + std::to_string(code) + ")";
}

std::string writeFailure(int code) {
  return code == AVERROR(ENOSPC) ? "The disk is full." : "The video could not be written: " + avText(code) + ".";
}

std::string utf8(const std::wstring& text) {
  const int size = WideCharToMultiByte(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), nullptr, 0, nullptr, nullptr);
  std::string out(static_cast<size_t>(size), '\0');
  WideCharToMultiByte(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), out.data(), size, nullptr, nullptr);
  return out;
}

int codecOf(const std::string& format) { return format == "h264" ? AV_CODEC_ID_H264 : format == "hevc" ? AV_CODEC_ID_HEVC : format == "av1" ? AV_CODEC_ID_AV1 : AV_CODEC_ID_NONE; }

// An adapter's encoders in the order they are tried. Windows' own encoder is the one for any adapter that has no encoder of its own
// in FFmpeg; it cannot make AV1, and a clip must never be encoded in software.
std::vector<std::string> encodersFor(UINT vendor, const std::string& format) {
  switch (vendor) {
    case 0x10DE: return {format + "_nvenc"};
    case 0x1002: return {format + "_amf"};
    case 0x8086: return {format + "_qsv"};
    default: return format == "av1" ? std::vector<std::string>{} : std::vector<std::string>{format + "_mf"};
  }
}

UINT vendorOf(ID3D11Device* device) {
  ComPtr<IDXGIDevice> dxgi;
  ComPtr<IDXGIAdapter> adapter;
  DXGI_ADAPTER_DESC desc{};
  if (SUCCEEDED(device->QueryInterface(IID_PPV_ARGS(&dxgi))) && SUCCEEDED(dxgi->GetAdapter(&adapter)) && SUCCEEDED(adapter->GetDesc(&desc))) return desc.VendorId;
  return 0;
}

// The encoder, its device and frames, and the file. Owned by the worker (or by a probe); the render thread only draws into frames.
struct Pipeline {
  AVBufferRef* hw = nullptr;      // the app's own D3D11 device as an FFmpeg device
  AVBufferRef* frames = nullptr;  // NV12 frames of that device, one texture each, allocated per frame
  AVBufferRef* qsv = nullptr;
  AVBufferRef* qsvFrames = nullptr;
  AVCodecContext* codec = nullptr;
  AVFormatContext* out = nullptr;
  AVStream* stream = nullptr;
  bool headerWritten = false, fileCreated = false, discarded = false;
  int packets = 0;   // written to the file: what makes a clip real
  int accepted = 0;  // pictures the encoder took in; a busy encoder (EAGAIN) took none
  HANDLE guard = INVALID_HANDLE_VALUE;  // the empty file the panel reserved, adopted by handle: every write and a delete go through it, never through its name again
  ~Pipeline() {
    avcodec_free_context(&codec);
    if (out) { if (out->pb) { if (!discarded) avio_flush(out->pb); av_freep(&out->pb->buffer); avio_context_free(&out->pb); } avformat_free_context(out); }
    av_buffer_unref(&qsvFrames);
    av_buffer_unref(&qsv);
    av_buffer_unref(&frames);
    av_buffer_unref(&hw);
    if (guard != INVALID_HANDLE_VALUE) CloseHandle(guard);
  }
};

bool makeFrames(Pipeline* p, ID3D11Device* device, Size size, std::string* why) {
  p->hw = av_hwdevice_ctx_alloc(AV_HWDEVICE_TYPE_D3D11VA);
  if (!p->hw) { *why = "The GPU could not be shared with the video encoder."; return false; }
  auto* d3 = static_cast<AVD3D11VADeviceContext*>(reinterpret_cast<AVHWDeviceContext*>(p->hw->data)->hwctx);
  d3->device = device;
  device->AddRef();  // the FFmpeg device context releases it
  int code = av_hwdevice_ctx_init(p->hw);
  if (code < 0) { *why = "The GPU could not be shared with the video encoder: " + avText(code) + "."; return false; }
  p->frames = av_hwframe_ctx_alloc(p->hw);
  auto* fc = reinterpret_cast<AVHWFramesContext*>(p->frames->data);
  fc->format = AV_PIX_FMT_D3D11;
  fc->sw_format = AV_PIX_FMT_NV12;
  fc->width = size.width;
  fc->height = size.height;
  // No array pool: this driver refuses NV12 array textures that can be rendered to, so each frame is its own texture.
  fc->initial_pool_size = 0;
  static_cast<AVD3D11VAFramesContext*>(fc->hwctx)->BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_VIDEO_ENCODER;
  code = av_hwframe_ctx_init(p->frames);
  if (code < 0) { *why = "The GPU cannot make " + pixels(size) + " encoder frames: " + avText(code) + "."; return false; }
  return true;
}

// Opens one named encoder on the pipeline's frames. False with the reason when this encoder cannot take the format here.
bool openEncoder(Pipeline* p, const std::string& name, Size size, int bitrate, std::string* why) {
  const AVCodec* codec = avcodec_find_encoder_by_name(name.c_str());
  if (!codec) { *why = name + " is not in the FFmpeg build."; return false; }
  AVBufferRef* frames = p->frames;
  if (name.size() > 4 && name.compare(name.size() - 4, 4, "_qsv") == 0) {
    // Quick Sync takes its own frames, mapped from the app's device.
    if (av_hwdevice_ctx_create_derived(&p->qsv, AV_HWDEVICE_TYPE_QSV, p->hw, 0) < 0 ||
        av_hwframe_ctx_create_derived(&p->qsvFrames, AV_PIX_FMT_QSV, p->qsv, p->frames, AV_HWFRAME_MAP_DIRECT) < 0) {
      *why = "Quick Sync cannot take frames from the app's GPU device.";
      return false;
    }
    frames = p->qsvFrames;
  }
  avcodec_free_context(&p->codec);
  p->codec = avcodec_alloc_context3(codec);
  AVCodecContext* c = p->codec;
  c->width = size.width;
  c->height = size.height;
  c->time_base = {1, 1000};
  c->framerate = {kFps, 1};
  c->pix_fmt = frames == p->frames ? AV_PIX_FMT_D3D11 : AV_PIX_FMT_QSV;
  c->hw_frames_ctx = av_buffer_ref(frames);
  c->bit_rate = c->rc_max_rate = bitrate;
  c->rc_buffer_size = bitrate;
  c->gop_size = kFps;  // a keyframe every second starts each 1 s fragment
  c->max_b_frames = 0;
  c->color_range = AVCOL_RANGE_MPEG;
  c->colorspace = AVCOL_SPC_BT709;
  c->color_primaries = AVCOL_PRI_BT709;
  c->color_trc = AVCOL_TRC_BT709;
  c->flags |= AV_CODEC_FLAG_GLOBAL_HEADER;
  AVDictionary* options = nullptr;
  if (name.find("_nvenc") != std::string::npos) { av_dict_set(&options, "delay", "0", 0); av_dict_set(&options, "preset", "p4", 0); av_dict_set(&options, "tune", "ll", 0); av_dict_set(&options, "rc", "cbr", 0); }
  else if (name.find("_amf") != std::string::npos) { av_dict_set(&options, "usage", "lowlatency", 0); av_dict_set(&options, "rc", "cbr", 0); }
  else if (name.find("_qsv") != std::string::npos) av_dict_set(&options, "async_depth", "1", 0);
  else if (name.find("_mf") != std::string::npos) av_dict_set(&options, "hw_encoding", "1", 0);
  const int code = avcodec_open2(c, codec, &options);
  av_dict_free(&options);
  if (code < 0) { *why = name + " would not open at " + pixels(size) + ": " + avText(code) + "."; return false; }
  return true;
}

// Opens the first encoder of the adapter that takes the format; `reason` names each one that refused.
bool openFormat(Pipeline* p, ID3D11Device* device, const std::string& format, Size size, int bitrate, std::string* reason, std::string* encoder = nullptr) {
  if (!makeFrames(p, device, size, reason)) return false;
  const std::vector<std::string> names = encodersFor(vendorOf(device), format);
  if (names.empty()) { *reason = "No hardware encoder on this GPU makes " + format + "."; return false; }
  std::string tried;
  for (const std::string& name : names) {
    std::string why;
    if (openEncoder(p, name, size, bitrate, &why)) { if (encoder) *encoder = name; LOGI("[host] video encoder %s opened at %s", name.c_str(), pixels(size).c_str()); return true; }
    tried += (tried.empty() ? "" : " ") + why;
  }
  *reason = "No hardware encoder on this GPU opens " + format + ": " + tried;
  return false;
}

int writeHandle(void* opaque, const uint8_t* data, int size) {
  for (int done = 0; done < size;) {
    DWORD wrote = 0;
    if (!WriteFile(static_cast<HANDLE>(opaque), data + done, DWORD(size - done), &wrote, nullptr) || wrote == 0) return AVERROR(EIO);
    done += int(wrote);
  }
  return size;
}

int64_t seekHandle(void* opaque, int64_t offset, int whence) {
  const HANDLE file = static_cast<HANDLE>(opaque);
  LARGE_INTEGER at{}, now{};
  whence &= ~AVSEEK_FORCE;  // a hint that a seek may be costly, not a different origin
  if (whence == AVSEEK_SIZE) return GetFileSizeEx(file, &now) ? now.QuadPart : AVERROR(EIO);
  at.QuadPart = offset;
  return SetFilePointerEx(file, at, &now, whence == SEEK_SET ? FILE_BEGIN : whence == SEEK_CUR ? FILE_CURRENT : FILE_END) ? now.QuadPart : AVERROR(EIO);
}

std::atomic<bool> g_stallFence{false};
std::atomic<int> g_encodeCalls{0};

// "<volume serial>:<file index>", the form Node reads from an open handle; the panel names the file it reserved this way.
std::string idOf(const BY_HANDLE_FILE_INFORMATION& info) {
  return std::to_string(info.dwVolumeSerialNumber) + ":" + std::to_string((uint64_t(info.nFileIndexHigh) << 32) | info.nFileIndexLow);
}

bool openFile(Pipeline* p, const std::wstring& path, const std::string& fileId, bool stereo, std::string* why) {
  const std::string name = utf8(path);
  // The panel reserved this name by creating an empty file and names it by identity; it is adopted once, and everything after goes
  // through this handle, opened without delete or write sharing so nothing can move or replace it while it is written. A file that
  // holds bytes, is not there or is not the one named is not the reservation and is left exactly as it is.
  const HANDLE file = CreateFileW(path.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
  LARGE_INTEGER size{};
  BY_HANDLE_FILE_INFORMATION info{};
  if (file == INVALID_HANDLE_VALUE || !GetFileSizeEx(file, &size) || !GetFileInformationByHandle(file, &info) || size.QuadPart != 0 || info.nNumberOfLinks != 1 || (!fileId.empty() && idOf(info) != fileId) || (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT))) {
    if (file != INVALID_HANDLE_VALUE) CloseHandle(file);
    *why = "The video file is not the empty one reserved for this recording, so it was left as it is.";
    return false;
  }
  p->guard = file;
  p->fileCreated = true;
  if (avformat_alloc_output_context2(&p->out, nullptr, "mp4", name.c_str()) < 0) { *why = "The MP4 writer could not start."; return false; }
  p->stream = avformat_new_stream(p->out, nullptr);
  avcodec_parameters_from_context(p->stream->codecpar, p->codec);
  p->stream->time_base = p->codec->time_base;
  p->stream->avg_frame_rate = p->codec->framerate;
  if (p->codec->codec_id == AV_CODEC_ID_HEVC) p->stream->codecpar->codec_tag = MKTAG('h', 'v', 'c', '1');  // plays in more players than hev1
  // The header says the eyes are side by side, so a player or the panel can tell without being told. The MP4 muxer does not write
  // a stereo 3D box for this FFmpeg build, so the layout is a metadata key of the file.
  if (stereo) av_dict_set(&p->out->metadata, "xrb_eyes", "side-by-side", 0);
  uint8_t* buffer = static_cast<uint8_t*>(av_malloc(1 << 16));
  p->out->pb = buffer ? avio_alloc_context(buffer, 1 << 16, 1, p->guard, nullptr, writeHandle, seekHandle) : nullptr;
  if (!p->out->pb) { av_free(buffer); *why = "The video file could not be opened for writing."; return false; }
  p->out->flags |= AVFMT_FLAG_CUSTOM_IO;
  AVDictionary* options = nullptr;
  av_dict_set(&options, "movflags", "frag_keyframe+empty_moov+default_base_moof+use_metadata_tags", 0);
  av_dict_set(&options, "frag_duration", "1000000", 0);
  const int code = avformat_write_header(p->out, &options);
  av_dict_free(&options);
  if (code < 0) { *why = writeFailure(code); return false; }
  p->headerWritten = true;
  return true;
}

// Sends one frame (null drains) and writes every packet the encoder has ready. 0 or an AVERROR.
int encode(Pipeline* p, AVFrame* frame) {
  if (frame) g_encodeCalls++;
  int code = avcodec_send_frame(p->codec, frame);
  if (code < 0 && code != AVERROR_EOF) return code;
  if (frame && code >= 0) p->accepted++;
  AVPacket* packet = av_packet_alloc();
  while ((code = avcodec_receive_packet(p->codec, packet)) >= 0) {
    av_packet_rescale_ts(packet, p->codec->time_base, p->stream->time_base);
    packet->stream_index = p->stream->index;
    const int written = av_interleaved_write_frame(p->out, packet);
    if (written < 0) { av_packet_free(&packet); return written; }
    p->packets++;
  }
  av_packet_free(&packet);
  return code == AVERROR(EAGAIN) || code == AVERROR_EOF ? 0 : code;
}

// Submitted GPU work is not finished work: the event query signals once everything issued before it has completed.
bool waitConverted(ID3D11Device* device, ID3D11Query* query) {
  if (!query) return true;
  ComPtr<ID3D11DeviceContext> context;
  device->GetImmediateContext(&context);
  const auto until = Clock::now() + std::chrono::milliseconds(1000);
  for (;;) {
    BOOL done = FALSE;
    const HRESULT hr = context->GetData(query, &done, sizeof done, 0);
    if (hr == S_OK && done && !g_stallFence) return true;
    if (FAILED(hr) || Clock::now() > until) return false;
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
}

}  // namespace

const std::vector<std::string>& allFormats() {
  static const std::vector<std::string> formats{"h264", "hevc", "av1"};
  return formats;
}

Size limitFor(const std::string& format) {
  // H.264 level 5.1 tops out at 4096 x 2304; HEVC and AV1 hardware encoders take 8K.
  return format == "h264" ? Size{4096, 2304} : Size{8192, 4320};
}

Size codedSize(int pageWidth, int pageHeight, bool stereo, const std::string& format) {
  const int unit = stereo ? 4 : 2;
  Size size{pageWidth - pageWidth % unit, pageHeight - pageHeight % 2};
  if (size.width < 16 || size.height < 16) return {};
  const Size limit = limitFor(format);
  if (size.width > limit.width || size.height > limit.height) {
    const double scale = (std::min)(double(limit.width) / size.width, double(limit.height) / size.height);
    size.width = (static_cast<int>(size.width * scale) / unit) * unit;
    size.height = (static_cast<int>(size.height * scale) / 2) * 2;
  }
  return size;
}

int bitrateFor(int width, int height, const std::string& format) {
  const double perPixel = format == "hevc" ? 0.10 : format == "av1" ? 0.08 : 0.15;
  return int((std::min)(40e6, (std::max)(2e6, double(width) * height * kFps * perPixel)));
}

std::string unavailable() {
  static const std::string why = [] {
    for (const wchar_t* dll : {XRB_FFMPEG_DLLS}) {
      if (!LoadLibraryExW(dll, nullptr, LOAD_LIBRARY_SEARCH_APPLICATION_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32))
        return "Video is off: FFmpeg's " + utf8(dll) + " is not beside the app. Run the dependency fetch again.";
    }
    return std::string();
  }();
  return why;
}

// An encoder that opens may still refuse the device's own frames; one real hardware frame is encoded before a format is offered.
bool encodesDeviceFrame(Pipeline* p, std::string* why) {
  AVFrame* frame = av_frame_alloc();
  // The frames come from the D3D11 pool a recording feeds, not the encoder's own, so a path that cannot take them is not offered.
  if (!frame || av_hwframe_get_buffer(p->frames, frame, 0) < 0) { av_frame_free(&frame); *why = "The GPU could not make an encoder frame."; return false; }
  frame->pts = 0;
  AVFrame* sent = frame;
  int code = avcodec_send_frame(p->codec, sent);
  if (code >= 0) code = avcodec_send_frame(p->codec, nullptr);
  int packets = 0;
  AVPacket* packet = av_packet_alloc();
  while (code >= 0 && avcodec_receive_packet(p->codec, packet) >= 0) { packets++; av_packet_unref(packet); }
  av_packet_free(&packet);
  av_frame_free(&frame);
  if (packets == 0) { *why = "The encoder took the GPU's frame but made no picture: " + avText(code) + "."; return false; }
  return true;
}

std::string identity() {
  const std::string why = unavailable();
  return why.empty() ? std::string(av_version_info()) + "/" + std::to_string(avcodec_version()) : std::string();
}

std::vector<Offered> probeFormats(ID3D11Device* device) {
  std::vector<Offered> offered;
  ComPtr<ID3D11Multithread> threads;
  if (device && SUCCEEDED(device->QueryInterface(IID_PPV_ARGS(&threads)))) threads->SetMultithreadProtected(TRUE);
  for (const std::string& format : allFormats()) {
    Pipeline p;
    std::string why, encoder;
    if (device && openFormat(&p, device, format, {kProbeWidth, kProbeHeight}, bitrateFor(kProbeWidth, kProbeHeight, format), &why, &encoder) && encodesDeviceFrame(&p, &why)) offered.push_back({format, encoder});
    else LOGI("[host] video format %s not offered: %s", format.c_str(), why.c_str());
  }
  return offered;
}

// Shared by the Recorder (app and render threads) and its worker. The worker holds a reference, so an abandoned recorder never
// leaves it writing into freed memory.
struct Recorder::Core {
  std::wstring path;
  std::string fileId;
  std::string format;
  ComPtr<ID3D11Device> device;
  Size source, coded;  // the page's own size in whole chroma units; the size of one frame
  bool stereo = false;
  int bitrate = 0;

  std::mutex lock;
  std::condition_variable wake;
  struct Job { AVFrame* frame; double timeMs; ComPtr<ID3D11Query> converted; };
  std::deque<Job> queue;
  bool hold = false;  // tests: the worker leaves queued jobs alone
  AVBufferRef* frames = nullptr;  // the worker's; valid while `open`
  bool closing = false, done = false, open = false, unreleased = false;
  double stopMs = -1;
  std::atomic<bool> failed{false}, proven{false}, frameWanted{false};
  std::string failure;
  double firstMs = -1, lastMs = -1;
  uint64_t frameCount = 0;
  std::atomic<uint64_t> dropped{0};
  bool finished = false;  // the trailer was written
  std::thread worker;
};

namespace {

// Records why the clip cannot go on, once. The outcome itself is reported by poll() after the file is released.
std::atomic<int> g_injected{0};
bool takeInjected(int kind) { return g_injected.compare_exchange_strong(kind, 0); }

void refuse(Recorder::Core& c, const std::string& reason) {
  std::lock_guard<std::mutex> hold(c.lock);
  if (!c.failed) { c.failure = reason; c.failed = true; }
}

void runWorker(std::shared_ptr<Recorder::Core> core) {
  Recorder::Core& c = *core;
  std::string reason;
  {
    auto owned = std::make_unique<Pipeline>();
    Pipeline& p = *owned;
    AVFrame* held = nullptr;  // the newest picture, held to the stop for a page that stopped changing
    bool ready = openFormat(&p, c.device.Get(), c.format, c.coded, c.bitrate, &reason) && openFile(&p, c.path, c.fileId, c.stereo, &reason);
    if (!ready) refuse(c, reason);
    else {
      {
        std::lock_guard<std::mutex> hold(c.lock);
        c.frames = p.frames;
        c.open = true;
        c.frameWanted = true;
      }
      int64_t lastPts = -1;
      Clock::time_point lastAt = Clock::now();
      double lastPtsMs = 0;
      for (;;) {
        Recorder::Core::Job job{};
        {
          std::unique_lock<std::mutex> hold(c.lock);
          // A quiet page sends nothing: once a second its last picture is written again and the fragment closed, so the file on
          // disk always holds what was seen and a crash costs at most the last second.
          const bool woke = c.wake.wait_for(hold, std::chrono::seconds(1), [&] { return c.closing || c.failed || (!c.hold && !c.queue.empty()); });
          if (c.failed) break;
          if (!woke && held) {
            hold.unlock();
            held->pts = (std::max)(lastPts + 1, static_cast<int64_t>(lastPtsMs + std::chrono::duration<double, std::milli>(Clock::now() - lastAt).count()));
            lastPts = held->pts;
            const int code = takeInjected(2) ? AVERROR(EIO) : encode(&p, held);
            if (code < 0 || av_write_frame(p.out, nullptr) < 0 || (avio_flush(p.out->pb), p.out->pb->error < 0)) refuse(c, code < 0 ? writeFailure(code) : std::string("The video file could not be written."));
            else { std::lock_guard<std::mutex> again(c.lock); c.lastMs = c.firstMs + static_cast<double>(held->pts); }
            continue;
          }
          if (c.queue.empty()) break;
          if (c.hold && !c.closing) continue;
          job = std::move(c.queue.front());
          c.queue.pop_front();
        }
        if (!c.failed) {
          { std::lock_guard<std::mutex> hold(c.lock); if (c.firstMs < 0) c.firstMs = job.timeMs; }
          // The converter's work was submitted on the app's context; the encoder reads the frame only once the GPU has finished it.
          if (takeInjected(1) || !waitConverted(c.device.Get(), job.converted.Get())) refuse(c, "The GPU did not finish converting a frame in time.");
          else {
            job.frame->pts = (std::max)(lastPts + 1, static_cast<int64_t>(job.timeMs - c.firstMs));
            lastPts = job.frame->pts;
            lastAt = Clock::now();
            lastPtsMs = static_cast<double>(job.frame->pts);
            const int code = encode(&p, job.frame);
            if (code < 0) refuse(c, writeFailure(code));
            else {
              if (p.accepted > 0) c.proven = true;
              av_frame_free(&held);
              held = av_frame_alloc();
              av_frame_ref(held, job.frame);
              std::lock_guard<std::mutex> hold(c.lock);
              c.lastMs = job.timeMs;
              c.frameCount++;
            }
          }
        }
        av_frame_free(&job.frame);
      }
      // A page that did not change since its last picture is held to the stop, so the clip lasts as long as it was watched: the
      // last picture is sent again one frame before the stop, and the muxer shows the earlier one for the gap.
      if (!c.failed && held && c.stopMs - c.lastMs > 1000.0 / kFps * 1.5) {
        held->pts = (std::max)(lastPts + 1, static_cast<int64_t>(c.stopMs - c.firstMs - 1000.0 / kFps));
        const int code = encode(&p, held);
        if (code < 0) refuse(c, writeFailure(code));
        else { std::lock_guard<std::mutex> hold(c.lock); c.lastMs = c.stopMs; c.frameCount++; }
      }
      av_frame_free(&held);
      {
        std::lock_guard<std::mutex> hold(c.lock);
        c.open = false;
        c.frames = nullptr;
      }
      int code = c.failed ? 0 : encode(&p, nullptr);

      // A buffered write that failed later is still a failed clip: the last bytes are flushed and the file's own flush is checked before it is called finished.
      if (code >= 0 && p.headerWritten) { code = av_write_trailer(p.out); if (code >= 0) avio_flush(p.out->pb); if (code >= 0) code = p.out->pb->error < 0 ? p.out->pb->error : FlushFileBuffers(p.guard) ? 0 : AVERROR(EIO);
      }
      // One terminal path for every ending: after a failure or with no picture written nothing more may reach the file, a clip that
      // never took a real picture is emptied by its handle, and the handle is closed here once, its result joining the first failure,
      // before the clip is announced as finished or refused.
      if (code < 0 || p.packets == 0) p.discarded = true;
      const bool empty = code >= 0 && p.packets == 0;
      if (empty) c.proven = false;
      if (!c.proven && p.fileCreated && p.guard != INVALID_HANDLE_VALUE) { LARGE_INTEGER start{}; SetFilePointerEx(p.guard, start, nullptr, FILE_BEGIN); SetEndOfFile(p.guard); }
      if (p.guard != INVALID_HANDLE_VALUE) {
        const bool closed = CloseHandle(p.guard) != 0 && !(p.packets > 0 && takeInjected(3));
        p.guard = INVALID_HANDLE_VALUE;
        // A close that failed does not show the file let go: the clip is then never announced, and only the host process ending settles it.
        if (!closed) { std::lock_guard<std::mutex> hold(c.lock); c.unreleased = true; }
      }
      if (code < 0) refuse(c, writeFailure(code));
      else if (empty) refuse(c, "The encoder took the pictures but made no video.");
      else { std::lock_guard<std::mutex> hold(c.lock); c.finished = !c.failed; }
    }
    // A clip whose encoder never took a real frame is not a recording: the file this recorder adopted is emptied by its handle, which a
    // delete-sharing open would be needed to remove; the panel that reserved it removes an empty file.
    if (!c.proven && p.fileCreated && p.guard != INVALID_HANDLE_VALUE) { p.discarded = true; LARGE_INTEGER start{}; SetFilePointerEx(p.guard, start, nullptr, FILE_BEGIN); SetEndOfFile(p.guard); }
    owned.reset();
    std::deque<Recorder::Core::Job> unused;
    { std::lock_guard<std::mutex> hold(c.lock); unused.swap(c.queue); }
    for (auto& job : unused) av_frame_free(&job.frame);
  }
  { std::lock_guard<std::mutex> hold(c.lock); c.done = true; }
  c.wake.notify_all();
}

}  // namespace

// Render-thread state: the GPU converter from the page texture into encoder frames.
struct Recorder::Gpu {
  ComPtr<ID3D11VideoDevice> videoDevice;
  ComPtr<ID3D11VideoContext> videoContext;
  ComPtr<ID3D11VideoProcessorEnumerator> enumerator;
  ComPtr<ID3D11VideoProcessor> processor;
  ComPtr<ID3D11VideoProcessorInputView> input;
  Size coded, sourceSize;
  DXGI_FORMAT format = DXGI_FORMAT_UNKNOWN;
  // The page texture is bound only for shading, which a video processor cannot read; a GPU-only copy bound for rendering can be.
  ComPtr<ID3D11Texture2D> staged;

  bool prepare(const Tap& tap, Size source, Size coded_, DXGI_FORMAT pageFormat, std::string* why) {
    if (processor && coded == coded_ && sourceSize == source && format == pageFormat) return true;
    processor.Reset();
    staged.Reset();
    enumerator.Reset();
    input.Reset();
    if (FAILED(tap.device->QueryInterface(IID_PPV_ARGS(&videoDevice))) || FAILED(tap.context->QueryInterface(IID_PPV_ARGS(&videoContext)))) { *why = "This GPU has no video processor."; return false; }
    D3D11_VIDEO_PROCESSOR_CONTENT_DESC content{};
    content.InputFrameFormat = D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE;
    content.InputFrameRate = content.OutputFrameRate = {kFps, 1};
    content.InputWidth = source.width;
    content.InputHeight = source.height;
    content.OutputWidth = coded_.width;
    content.OutputHeight = coded_.height;
    content.Usage = D3D11_VIDEO_USAGE_OPTIMAL_SPEED;
    UINT inputFlags = 0, outputFlags = 0;
    if (FAILED(videoDevice->CreateVideoProcessorEnumerator(&content, &enumerator)) ||
        FAILED(enumerator->CheckVideoProcessorFormat(pageFormat, &inputFlags)) || !(inputFlags & D3D11_VIDEO_PROCESSOR_FORMAT_SUPPORT_INPUT) ||
        FAILED(enumerator->CheckVideoProcessorFormat(DXGI_FORMAT_NV12, &outputFlags)) || !(outputFlags & D3D11_VIDEO_PROCESSOR_FORMAT_SUPPORT_OUTPUT) ||
        FAILED(videoDevice->CreateVideoProcessor(enumerator.Get(), 0, &processor))) {
      *why = "This GPU's video processor cannot convert the page to encoder frames.";
      processor.Reset();
      return false;
    }
    // Page pixels are full-range RGB; the clip is limited-range BT.709, as its header declares.
    D3D11_VIDEO_PROCESSOR_COLOR_SPACE rgb{}, yuv{};
    rgb.RGB_Range = 0;
    yuv.YCbCr_Matrix = 1;
    yuv.Nominal_Range = D3D11_VIDEO_PROCESSOR_NOMINAL_RANGE_16_235;
    videoContext->VideoProcessorSetStreamColorSpace(processor.Get(), 0, &rgb);
    videoContext->VideoProcessorSetOutputColorSpace(processor.Get(), &yuv);
    videoContext->VideoProcessorSetStreamFrameFormat(processor.Get(), 0, D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE);
    const RECT from{0, 0, source.width, source.height}, to{0, 0, coded_.width, coded_.height};
    videoContext->VideoProcessorSetStreamSourceRect(processor.Get(), 0, TRUE, &from);
    videoContext->VideoProcessorSetStreamDestRect(processor.Get(), 0, TRUE, &to);
    videoContext->VideoProcessorSetOutputTargetRect(processor.Get(), TRUE, &to);
    D3D11_TEXTURE2D_DESC copy{};
    copy.Width = source.width;
    copy.Height = source.height;
    copy.MipLevels = copy.ArraySize = 1;
    copy.Format = pageFormat;
    copy.SampleDesc = {1, 0};
    copy.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
    if (FAILED(tap.device->CreateTexture2D(&copy, nullptr, &staged))) { *why = "The GPU could not make a copy of the page that its video processor can read."; processor.Reset(); return false; }
    D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC view{};
    view.ViewDimension = D3D11_VPIV_DIMENSION_TEXTURE2D;
    if (FAILED(videoDevice->CreateVideoProcessorInputView(staged.Get(), enumerator.Get(), &view, &input))) { *why = "The page could not be read by the video processor."; processor.Reset(); return false; }
    coded = coded_;
    sourceSize = source;
    format = pageFormat;
    return true;
  }

  // One blit of the whole page into the frame's texture; a page larger than the encoder takes is scaled by the same blit.
  bool blit(const Tap& tap, Size source, const AVFrame* frame, ComPtr<ID3D11Query>* fence, std::string* why) {
    // Only the source-sized top-left area is the page's picture; the copy stays on the GPU.
    const D3D11_BOX area{0, 0, 0, static_cast<UINT>(source.width), static_cast<UINT>(source.height), 1};
    tap.context->CopySubresourceRegion(staged.Get(), 0, 0, 0, 0, tap.page, 0, &area);
    D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC view{};
    view.ViewDimension = D3D11_VPOV_DIMENSION_TEXTURE2DARRAY;
    const UINT slice = static_cast<UINT>(reinterpret_cast<intptr_t>(frame->data[1]));
    view.Texture2DArray = {0, slice, 1};
    ComPtr<ID3D11VideoProcessorOutputView> output;
    if (FAILED(videoDevice->CreateVideoProcessorOutputView(reinterpret_cast<ID3D11Texture2D*>(frame->data[0]), enumerator.Get(), &view, &output))) { *why = "The encoder frame could not be written by the video processor."; return false; }
    D3D11_VIDEO_PROCESSOR_STREAM stream{};
    stream.Enable = TRUE;
    stream.pInputSurface = input.Get();
    const HRESULT hr = videoContext->VideoProcessorBlt(processor.Get(), output.Get(), 0, 1, &stream);
    if (FAILED(hr)) { *why = "The page could not be converted to an encoder frame (" + hex(hr) + ")."; return false; }
    // Each frame has its own marker: a shared one is ended again by the next frame and cannot say when this one is done.
    D3D11_QUERY_DESC q{};
    q.Query = D3D11_QUERY_EVENT;
    if (FAILED(tap.device->CreateQuery(&q, fence->ReleaseAndGetAddressOf()))) { *why = "The GPU could not track the converted frame."; return false; }
    tap.context->End(fence->Get());
    tap.context->Flush();
    return true;
  }
};

Recorder::Recorder() : gpu_(std::make_unique<Gpu>()) {}

Recorder::~Recorder() {
  if (!core_) return;
  Core& c = *core_;
  cancel();
  std::unique_lock<std::mutex> hold(c.lock);
  const bool done = c.done || (!abandoned_ && c.wake.wait_for(hold, std::chrono::milliseconds(kExitWaitMs), [&] { return c.done; }));
  hold.unlock();
  // A worker that has not finished keeps its own reference and the clip; the process ending cuts a fragmented file at its
  // last complete fragment, which the panel recovers.
  if (c.worker.joinable()) { if (done) c.worker.join(); else c.worker.detach(); }
}

bool Recorder::start(const std::wstring& path, ID3D11Device* device, int pageWidth, int pageHeight, bool stereo, const std::string& format, std::string* reason, const std::string& fileId) {
  if (core_) { *reason = "A video is already recording."; return false; }
  if (const std::string why = unavailable(); !why.empty()) { *reason = why; return false; }
  if (codecOf(format) == AV_CODEC_ID_NONE) { *reason = "The video format \"" + format + "\" is not one this app records."; return false; }
  const Size coded = codedSize(pageWidth, pageHeight, stereo, format);
  if (coded.width == 0) { *reason = "The app's page is too small to record."; return false; }
  if (!device) { *reason = "The app has no GPU device to record from."; return false; }
  ComPtr<ID3D11Multithread> threads;
  if (FAILED(device->QueryInterface(IID_PPV_ARGS(&threads)))) { *reason = "The GPU device cannot be shared with the video encoder."; return false; }
  threads->SetMultithreadProtected(TRUE);  // the encoder uses the app's device from its own thread
  auto core = std::make_shared<Core>();
  core->path = path;
  core->fileId = fileId;
  core->format = format;
  core->device = device;
  core->stereo = stereo;
  core->source = {pageWidth - pageWidth % (stereo ? 4 : 2), pageHeight - pageHeight % 2};
  core->coded = coded;
  core->bitrate = bitrateFor(coded.width, coded.height, format);
  try {
    core->worker = std::thread([core] { runWorker(core); });
  } catch (const std::system_error&) {
    *reason = "The video encoder thread could not start.";
    return false;
  }
  core_ = std::move(core);
  queuedMs_ = -1;
  return true;
}

bool Recorder::poll(Result* out) {
  if (!core_) return false;
  Core& c = *core_;
  std::unique_lock<std::mutex> hold(c.lock);
  if (!c.done || c.unreleased) return false;
  Result result;
  result.width = c.coded.width;
  result.height = c.coded.height;
  result.frames = c.frameCount;
  result.dropped = c.dropped;
  result.durationMs = c.lastMs >= 0 ? c.lastMs - c.firstMs + 1000.0 / kFps : 0;
  result.recorded = c.proven;
  if (c.failed) result.reason = c.failure;
  else if (c.frameCount == 0) result.reason = "No frame arrived before the recording stopped.";
  else result.ok = c.finished;
  hold.unlock();
  if (c.worker.joinable()) c.worker.join();
  core_.reset();
  gpu_ = std::make_unique<Gpu>();
  stopAsked_.reset();
  *out = result;
  return true;
}

bool Recorder::proven() const { return core_ && core_->proven; }

Mode Recorder::mode() const {
  Mode mode;
  if (!core_) return mode;
  mode.size = core_->coded;
  mode.bitrate = core_->bitrate;
  return mode;
}

void injectFailure(int kind) { g_injected = kind; }
void stallFence(bool on) { g_stallFence = on; }
int encodeCalls() { return g_encodeCalls; }

void Recorder::holdWorker(bool on) {
  { std::lock_guard<std::mutex> hold(core_->lock); core_->hold = on; }
  core_->wake.notify_all();
}

std::vector<const void*> Recorder::pendingMarkers() const {
  std::lock_guard<std::mutex> hold(core_->lock);
  std::vector<const void*> markers;
  for (const auto& job : core_->queue) markers.push_back(job.converted.Get());
  return markers;
}

bool Recorder::takeFrameRequest() { return core_ && core_->frameWanted.exchange(false); }

void Recorder::abandon() { abandoned_ = true; }

bool Recorder::write(const Tap& tap, std::string* reason) {
  if (!core_) { *reason = "The recording is not running."; return false; }
  Core& c = *core_;
  if (c.failed) { std::lock_guard<std::mutex> hold(c.lock); *reason = c.failure; return false; }
  D3D11_TEXTURE2D_DESC page{};
  tap.page->GetDesc(&page);
  const int unit = c.stereo ? 4 : 2;
  if (!(Size{static_cast<int>(page.Width) - static_cast<int>(page.Width) % unit, static_cast<int>(page.Height) - static_cast<int>(page.Height) % 2} == c.source)) { *reason = "The app's size changed while recording."; return false; }
  if (queuedMs_ >= 0 && tap.timeMs - queuedMs_ < 1000.0 / kFps * 0.9) return true;
  AVFrame* frame = nullptr;
  {
    // The first latched stop ends admission: pictures drawn after it are not queued, so the worker drains only what was admitted.
    std::lock_guard<std::mutex> hold(c.lock);
    if (c.closing || !c.open) return true;  // no encoder is open yet
    if (c.queue.size() >= kQueueLimit) { c.dropped++; return true; }
    frame = av_frame_alloc();
    if (!frame || av_hwframe_get_buffer(c.frames, frame, 0) < 0) {
      av_frame_free(&frame);
      c.failure = "The GPU could not make an encoder frame.";
      c.failed = true;
      *reason = c.failure;
      return false;
    }
  }
  std::string why;
  ComPtr<ID3D11Query> fence;
  if (!gpu_->prepare(tap, c.source, c.coded, page.Format, &why) || !gpu_->blit(tap, c.source, frame, &fence, &why)) {
    av_frame_free(&frame);
    std::lock_guard<std::mutex> hold(c.lock);
    c.failure = why;
    c.failed = true;
    *reason = why;
    return false;
  }
  queuedMs_ = tap.timeMs;
  { std::lock_guard<std::mutex> hold(c.lock); c.queue.push_back({frame, tap.timeMs, fence}); }
  c.wake.notify_one();
  return true;
}

void Recorder::requestStop(double timeMs) {
  if (!core_ || stopAsked_) return;
  { std::lock_guard<std::mutex> hold(core_->lock); core_->closing = true; core_->stopMs = timeMs; }
  stopAsked_ = Clock::now();
  core_->wake.notify_all();
}

void Recorder::cancel() {
  if (!core_) return;
  { std::lock_guard<std::mutex> hold(core_->lock); core_->closing = true; if (core_->stopMs < 0) core_->stopMs = 0; }
  core_->wake.notify_all();
}

Result Recorder::stop(double timeMs, int waitMs) {
  if (!core_) { Result none; none.reason = "The recording was not started."; return none; }
  requestStop(timeMs);
  const auto until = Clock::now() + std::chrono::milliseconds(waitMs);
  Result result;
  while (!poll(&result)) {
    if (Clock::now() > until) { result = Result(); result.reason = "The video encoder is still finishing the file."; return result; }
    std::this_thread::sleep_for(std::chrono::milliseconds(2));
  }
  return result;
}

}  // namespace videorec
