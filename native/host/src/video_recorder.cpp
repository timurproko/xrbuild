#include "video_recorder.h"

#include <windows.h>
#include <objbase.h>
#include <d3d11.h>
#include <d3d11_4.h>
#include <mfapi.h>
#include <mferror.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <codecapi.h>
#include <wrl/client.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdio>
#include <cstring>
#include <deque>
#include <mutex>
#include <thread>

#include "log.h"

#pragma comment(lib, "mfplat.lib")
#pragma comment(lib, "mfreadwrite.lib")
#pragma comment(lib, "mf.lib")
#pragma comment(lib, "mfuuid.lib")
#pragma comment(lib, "d3d11.lib")

using Microsoft::WRL::ComPtr;

namespace videorec {

namespace {

using Clock = std::chrono::steady_clock;
constexpr size_t kPoolSize = 6;       // surfaces in flight, plus the one the clip holds for a still page
constexpr int kProbeFrames = 30;      // one second of work at kFps, after the first frame has started the encoder
constexpr int kMarkerWaitMs = 4000, kFinalizeWaitMs = 10000, kStopWaitMs = 15000, kExitWaitMs = 5000;
constexpr LONGLONG kFrame100ns = 10000000LL / kFps;

std::string hex(HRESULT hr) {
  char text[16];
  snprintf(text, sizeof text, "0x%08lx", static_cast<unsigned long>(hr));
  return text;
}

std::string pixels(Size size) { return std::to_string(size.width) + " x " + std::to_string(size.height); }

std::string writeFailure(HRESULT hr) {
  return hr == HRESULT_FROM_WIN32(ERROR_DISK_FULL) || hr == HRESULT_FROM_WIN32(ERROR_HANDLE_DISK_FULL) ? "The disk is full." : "The video could not be written (" + hex(hr) + ").";
}

// Starts COM on this thread for its lifetime. A thread already in another apartment keeps it; any other failure is a failure.
struct ComScope {
  HRESULT hr = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  bool owned = SUCCEEDED(hr);
  bool usable() const { return owned || hr == RPC_E_CHANGED_MODE; }
  ~ComScope() { if (owned) CoUninitialize(); }
};

struct MfScope {
  HRESULT hr = MFStartup(MF_VERSION, MFSTARTUP_LITE);
  bool usable() const { return SUCCEEDED(hr); }
  ~MfScope() { if (SUCCEEDED(hr)) MFShutdown(); }
};

// Answers the sink writer's asynchronous markers and finalize, so every wait on the encoder has a deadline.
struct SinkEvents : IMFSinkWriterCallback {
  std::mutex lock;
  std::condition_variable wake;
  std::vector<Clock::time_point> markers;
  bool finalized = false;
  HRESULT finalizeHr = E_PENDING;
  std::atomic<long> refs{1};
  STDMETHODIMP QueryInterface(REFIID id, void** out) override {
    if (id == __uuidof(IUnknown) || id == __uuidof(IMFSinkWriterCallback)) { *out = static_cast<IMFSinkWriterCallback*>(this); AddRef(); return S_OK; }
    *out = nullptr;
    return E_NOINTERFACE;
  }
  STDMETHODIMP_(ULONG) AddRef() override { return ++refs; }
  STDMETHODIMP_(ULONG) Release() override { const long left = --refs; if (!left) delete this; return left; }
  STDMETHODIMP OnFinalize(HRESULT hr) override { { std::lock_guard<std::mutex> hold(lock); finalized = true; finalizeHr = hr; } wake.notify_all(); return S_OK; }
  STDMETHODIMP OnMarker(DWORD, void*) override { { std::lock_guard<std::mutex> hold(lock); markers.push_back(Clock::now()); } wake.notify_all(); return S_OK; }
  bool waitMarkers(size_t count, int ms) {
    std::unique_lock<std::mutex> hold(lock);
    return wake.wait_for(hold, std::chrono::milliseconds(ms), [&] { return markers.size() >= count; });
  }
  bool waitFinalized(int ms) {
    std::unique_lock<std::mutex> hold(lock);
    return wake.wait_for(hold, std::chrono::milliseconds(ms), [&] { return finalized; });
  }
};

// Encoder surfaces. A surface is free when nothing holds it: the queue, a sample the encoder still owns, the clip's held picture.
struct Pool {
  std::mutex lock;
  std::vector<ComPtr<ID3D11Texture2D>> textures;
  std::vector<int> refs, freeList;
  int take() {
    std::lock_guard<std::mutex> hold(lock);
    if (freeList.empty()) return -1;
    const int index = freeList.back();
    freeList.pop_back();
    refs[index] = 1;
    return index;
  }
  void add(int index) { std::lock_guard<std::mutex> hold(lock); refs[index]++; }
  void drop(int index) { std::lock_guard<std::mutex> hold(lock); if (--refs[index] == 0) freeList.push_back(index); }
};

// Runs when the encoder has released a sample: only then may the surface under it be drawn into again.
struct SampleRelease : IMFAsyncCallback {
  std::shared_ptr<Pool> pool;
  int index;
  std::atomic<long> refs{1};
  SampleRelease(std::shared_ptr<Pool> owner, int slot) : pool(std::move(owner)), index(slot) {}
  STDMETHODIMP QueryInterface(REFIID id, void** out) override {
    if (id == __uuidof(IUnknown) || id == __uuidof(IMFAsyncCallback)) { *out = static_cast<IMFAsyncCallback*>(this); AddRef(); return S_OK; }
    *out = nullptr;
    return E_NOINTERFACE;
  }
  STDMETHODIMP_(ULONG) AddRef() override { return ++refs; }
  STDMETHODIMP_(ULONG) Release() override { const long left = --refs; if (!left) delete this; return left; }
  STDMETHODIMP GetParameters(DWORD*, DWORD*) override { return E_NOTIMPL; }
  STDMETHODIMP Invoke(IMFAsyncResult*) override { pool->drop(index); return S_OK; }
};

// An NV12 surface as an encoder sample. With `tracked`, the pool surface stays reserved until the encoder lets go of the sample.
ComPtr<IMFSample> surfaceSample(ID3D11Texture2D* texture, Size size, LONGLONG time, const std::shared_ptr<Pool>& pool, int index, std::string* why) {
  ComPtr<IMFMediaBuffer> buffer;
  HRESULT hr = MFCreateDXGISurfaceBuffer(__uuidof(ID3D11Texture2D), texture, 0, FALSE, &buffer);
  if (FAILED(hr)) { *why = "The encoder surface could not be wrapped (" + hex(hr) + ")."; return nullptr; }
  buffer->SetCurrentLength(static_cast<DWORD>(size.width) * size.height * 3 / 2);
  ComPtr<IMFSample> sample;
  if (pool) {
    ComPtr<IMFTrackedSample> tracked;
    if (FAILED(MFCreateTrackedSample(&tracked)) || FAILED(tracked.As(&sample))) { *why = "Media Foundation could not make a sample."; return nullptr; }
    ComPtr<SampleRelease> release;
    release.Attach(new SampleRelease(pool, index));
    pool->add(index);
    if (FAILED(tracked->SetAllocator(release.Get(), nullptr))) { pool->drop(index); *why = "Media Foundation could not track a sample."; return nullptr; }
  } else if (FAILED(MFCreateSample(&sample))) {
    *why = "Media Foundation could not make a sample.";
    return nullptr;
  }
  if (FAILED(sample->AddBuffer(buffer.Get())) || FAILED(sample->SetSampleTime(time)) || FAILED(sample->SetSampleDuration(kFrame100ns))) { *why = "A sample could not be filled."; return nullptr; }
  return sample;
}

struct Sink {
  ComPtr<IMFSinkWriter> writer;
  ComPtr<IMFByteStream> stream;
  ComPtr<SinkEvents> events;
  DWORD index = 0;
  bool created = false;  // this process created the file, so it may delete it
};

void setColorSpace(IMFMediaType* type) {
  type->SetUINT32(MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709);
  type->SetUINT32(MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709);
  type->SetUINT32(MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709);
  type->SetUINT32(MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235);
}

// A writer for NV12 GPU surfaces on a hardware H.264 encoder. Converters are disabled so nothing is copied, converted or
// encoded in software behind the caller's back; a writer whose encoder is not hardware is refused.
bool openSink(Sink* sink, const std::wstring& path, Size size, int bitrate, IMFDXGIDeviceManager* manager, std::string* why) {
  HRESULT hr = MFCreateFile(MF_ACCESSMODE_WRITE, MF_OPENMODE_FAIL_IF_EXIST, MF_FILEFLAGS_NONE, path.c_str(), &sink->stream);
  if (FAILED(hr)) {
    *why = hr == HRESULT_FROM_WIN32(ERROR_FILE_EXISTS) ? "A video with that name already exists." : "The video file could not be created (" + hex(hr) + ").";
    return false;
  }
  sink->created = true;
  sink->events.Attach(new SinkEvents);
  ComPtr<IMFAttributes> attributes;
  if (FAILED(MFCreateAttributes(&attributes, 6))) { *why = "Media Foundation could not start."; return false; }
  attributes->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, TRUE);
  attributes->SetUINT32(MF_READWRITE_DISABLE_CONVERTERS, TRUE);
  attributes->SetUINT32(MF_SINK_WRITER_DISABLE_THROTTLING, TRUE);
  attributes->SetUnknown(MF_SINK_WRITER_D3D_MANAGER, manager);
  attributes->SetUnknown(MF_SINK_WRITER_ASYNC_CALLBACK, sink->events.Get());
  attributes->SetGUID(MF_TRANSCODE_CONTAINERTYPE, MFTranscodeContainerType_FMPEG4);
  hr = MFCreateSinkWriterFromURL(nullptr, sink->stream.Get(), attributes.Get(), &sink->writer);
  if (FAILED(hr)) { *why = "The video writer could not be created (" + hex(hr) + ")."; return false; }
  ComPtr<IMFMediaType> out, in;
  if (FAILED(MFCreateMediaType(&out)) || FAILED(MFCreateMediaType(&in))) { *why = "Media Foundation could not start."; return false; }
  out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  out->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
  out->SetUINT32(MF_MT_AVG_BITRATE, bitrate);
  out->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
  out->SetUINT32(MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High);
  MFSetAttributeSize(out.Get(), MF_MT_FRAME_SIZE, size.width, size.height);
  MFSetAttributeRatio(out.Get(), MF_MT_FRAME_RATE, kFps, 1);
  MFSetAttributeRatio(out.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
  setColorSpace(out.Get());
  hr = sink->writer->AddStream(out.Get(), &sink->index);
  if (FAILED(hr)) { *why = "No H.264 encoder on this PC takes a " + pixels(size) + " frame (" + hex(hr) + ")."; return false; }
  in->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  in->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_NV12);
  in->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
  MFSetAttributeSize(in.Get(), MF_MT_FRAME_SIZE, size.width, size.height);
  MFSetAttributeRatio(in.Get(), MF_MT_FRAME_RATE, kFps, 1);
  MFSetAttributeRatio(in.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
  setColorSpace(in.Get());
  hr = sink->writer->SetInputMediaType(sink->index, in.Get(), nullptr);
  if (FAILED(hr)) { *why = "No hardware H.264 encoder takes " + pixels(size) + " GPU frames (" + hex(hr) + ")."; return false; }
  hr = sink->writer->BeginWriting();
  if (FAILED(hr)) { *why = "The H.264 encoder would not start (" + hex(hr) + ")."; return false; }
  ComPtr<IMFSinkWriterEx> ex;
  bool hardware = false;
  if (SUCCEEDED(sink->writer.As(&ex))) {
    for (DWORD i = 0; i < 4 && !hardware; i++) {
      GUID category{};
      ComPtr<IMFTransform> transform;
      if (FAILED(ex->GetTransformForStream(sink->index, i, &category, &transform))) break;
      ComPtr<IMFAttributes> traits;
      UINT32 length = 0;
      hardware = category == MFT_CATEGORY_VIDEO_ENCODER && SUCCEEDED(transform->GetAttributes(&traits)) && SUCCEEDED(traits->GetStringLength(MFT_ENUM_HARDWARE_URL_Attribute, &length));
    }
  }
  if (!hardware) { *why = "The H.264 encoder Windows chose for " + pixels(size) + " is not a hardware encoder."; return false; }
  return true;
}

// Finalizes and closes a sink within a deadline. False when the encoder did not finish in time or failed.
bool closeSink(Sink* sink, std::string* why) {
  bool ok = true;
  if (sink->writer) {
    const HRESULT hr = sink->writer->Finalize();
    if (FAILED(hr)) { *why = "The video file could not be finished (" + hex(hr) + ")."; ok = false; }
    else if (!sink->events->waitFinalized(kFinalizeWaitMs)) { *why = "The video encoder did not finish in time."; ok = false; }
    else if (FAILED(sink->events->finalizeHr)) { *why = "The video file could not be finished (" + hex(sink->events->finalizeHr) + ")."; ok = false; }
  }
  sink->writer.Reset();
  if (sink->stream) sink->stream->Close();
  sink->stream.Reset();
  return ok;
}

// Throughput the encoder sustains at `size`, measured on a synthetic NV12 surface of mid-complexity content through a real
// writer into a file that is deleted again: frames per second over kProbeFrames after the first one has started the
// encoder. Marker times are when the sink says the earlier samples are done, so asynchronous acceptance cannot flatter it.
// Submitted GPU work is not finished work: the event query signals once everything issued before it has completed.
bool waitConverted(ID3D11Device* device, ID3D11Query* query) {
  if (!query) return true;
  ComPtr<ID3D11DeviceContext> context;
  device->GetImmediateContext(&context);
  const auto until = Clock::now() + std::chrono::milliseconds(1000);
  for (;;) {
    BOOL done = FALSE;
    const HRESULT hr = context->GetData(query, &done, sizeof done, 0);
    if (hr == S_OK && done) return true;
    if (FAILED(hr) || Clock::now() > until) return false;
    std::this_thread::sleep_for(std::chrono::milliseconds(1));
  }
}

bool measure(ID3D11Device* device, IMFDXGIDeviceManager* manager, const std::wstring& probePath, Size size, double* fps, std::string* why) {
  std::vector<uint8_t> data(static_cast<size_t>(size.width) * size.height * 3 / 2);
  uint32_t noise = 12345;
  for (int y = 0; y < size.height; y++)
    for (int x = 0; x < size.width; x++) {
      noise = noise * 1664525u + 1013904223u;
      data[static_cast<size_t>(y) * size.width + x] = static_cast<uint8_t>(40 + (x * 150 / size.width) + ((noise >> 24) & 15));
    }
  std::fill(data.begin() + static_cast<size_t>(size.width) * size.height, data.end(), 128);
  D3D11_TEXTURE2D_DESC desc{};
  desc.Width = size.width;
  desc.Height = size.height;
  desc.MipLevels = desc.ArraySize = 1;
  desc.Format = DXGI_FORMAT_NV12;
  desc.SampleDesc = {1, 0};
  desc.BindFlags = D3D11_BIND_RENDER_TARGET;
  D3D11_SUBRESOURCE_DATA initial{data.data(), static_cast<UINT>(size.width), 0};
  ComPtr<ID3D11Texture2D> texture;
  const HRESULT made = device->CreateTexture2D(&desc, &initial, &texture);
  if (FAILED(made)) { *why = "The GPU could not make a " + pixels(size) + " encoder surface (" + hex(made) + ")."; return false; }
  // CREATE_NEW refuses an occupied name, so cleanup below only ever deletes a file this probe made.
  HANDLE reserved = CreateFileW(probePath.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW, FILE_ATTRIBUTE_TEMPORARY, nullptr);
  if (reserved == INVALID_HANDLE_VALUE) { *why = "The probe file name was already in use."; return false; }
  CloseHandle(reserved);
  Sink sink;
  std::string closeWhy;
  const auto finish = [&](bool ok) {
    const bool closed = closeSink(&sink, &closeWhy);
    sink = Sink();
    DeleteFileW(probePath.c_str());
    if (ok && !closed) { *why = "The probe file could not be finished at " + pixels(size) + ": " + closeWhy; return false; }
    return ok;
  };
  if (!openSink(&sink, probePath, size, bitrateFor(size.width, size.height), manager, why)) return finish(false);
  for (int i = 0; i <= kProbeFrames; i++) {
    ComPtr<IMFSample> sample = surfaceSample(texture.Get(), size, i * kFrame100ns, nullptr, 0, why);
    if (!sample) return finish(false);
    const HRESULT hr = sink.writer->WriteSample(sink.index, sample.Get());
    if (FAILED(hr)) { *why = writeFailure(hr); return finish(false); }
    if (i == 0 || i == kProbeFrames) {
      sink.writer->PlaceMarker(sink.index, nullptr);
      if (!sink.events->waitMarkers(i == 0 ? 1 : 2, kMarkerWaitMs)) { *why = "The hardware encoder did not answer in time at " + pixels(size) + "."; return finish(false); }
    }
  }
  std::vector<Clock::time_point> marks;
  { std::lock_guard<std::mutex> hold(sink.events->lock); marks = sink.events->markers; }
  const double seconds = std::chrono::duration<double>(marks[1] - marks[0]).count();
  *fps = seconds > 0 ? kProbeFrames / seconds : 0;
  return finish(true);
}

}  // namespace

Size fitSize(int pageWidth, int pageHeight, bool stereo) {
  const int unit = stereo ? 4 : 2;
  return {pageWidth - pageWidth % unit, pageHeight - pageHeight % 2};
}

std::vector<Size> candidateSizes(int pageWidth, int pageHeight, bool stereo) {
  std::vector<Size> sizes;
  const Size fit = fitSize(pageWidth, pageHeight, stereo);
  if (fit.width < 16 || fit.height < 16) return sizes;
  const Size preset{kPresetEyeWidth * 2, kPresetEyeHeight};
  const bool fits = fit.width <= kMaxWidth && fit.height <= kMaxHeight;
  if (fits) sizes.push_back(fit);
  if (stereo && (!fits || fit.width * fit.height > preset.width * preset.height)) sizes.push_back(preset);
  return sizes;
}

std::string admit(int pageWidth, int pageHeight, bool stereo) {
  const Size fit = fitSize(pageWidth, pageHeight, stereo);
  if (fit.width < 16 || fit.height < 16) return "The app's page is too small to record.";
  if (candidateSizes(pageWidth, pageHeight, stereo).empty())
    return "The app's page is " + pixels(fit) + ", larger than the H.264 encoder takes (" + std::to_string(kMaxWidth) + " x " + std::to_string(kMaxHeight) + ").";
  return {};
}

int bitrateFor(int width, int height) {
  const double bits = double(width) * height * kFps * 0.15;
  return int((std::min)(40e6, (std::max)(2e6, bits)));
}

// Shared by the Recorder (app and render threads) and its worker. The worker holds a reference, so an abandoned
// recorder never leaves it writing into freed memory.
struct Recorder::Core {
  std::wstring path;
  ComPtr<ID3D11Device> device;
  Size source;  // the page's own coded size
  bool stereo = false;
  std::vector<Size> candidates;

  std::mutex lock;
  std::condition_variable wake;
  struct Job { int index; double timeMs; ComPtr<ID3D11Query> converted; };
  std::deque<Job> queue;
  bool closing = false, done = false, started = false, eventReady = false;
  double stopMs = -1;
  Event event;
  std::shared_ptr<Pool> pool;
  Size coded;
  std::atomic<bool> admitted{false}, failed{false}, proven{false};  // proven: a real page frame was converted and queued
  std::string failure;
  double firstMs = -1, lastMs = -1;
  uint64_t frames = 0;
  std::atomic<uint64_t> dropped{0};
  bool finished = false;  // Finalize succeeded
  std::thread worker;
};

namespace {

// Reports a refusal or failure once, with the reason for the person.
void refuse(Recorder::Core& c, const std::string& reason) {
  { std::lock_guard<std::mutex> hold(c.lock); if (!c.admitted) { c.event.kind = Event::Refused; c.event.reason = reason; c.eventReady = true; } if (!c.failed) { c.failure = reason; c.failed = true; } }
}

void runWorker(std::shared_ptr<Recorder::Core> core) {
  Recorder::Core& c = *core;
  Sink sink;
  std::shared_ptr<Pool> pool;
  int held = -1;  // the pool surface holding the newest picture
  {
    ComScope com;
    MfScope mf;
    if (!com.usable()) refuse(c, "COM could not start for the video encoder (" + hex(com.hr) + ").");
    else if (!mf.usable()) refuse(c, "Media Foundation could not start (" + hex(mf.hr) + ").");
    else {
      std::string reason;
      MFT_REGISTER_TYPE_INFO outType{MFMediaType_Video, MFVideoFormat_H264};
      IMFActivate** activates = nullptr;
      UINT32 count = 0;
      MFTEnumEx(MFT_CATEGORY_VIDEO_ENCODER, MFT_ENUM_FLAG_HARDWARE | MFT_ENUM_FLAG_SORTANDFILTER, nullptr, &outType, &activates, &count);
      for (UINT32 i = 0; i < count; i++) activates[i]->Release();
      CoTaskMemFree(activates);
      ComPtr<IMFDXGIDeviceManager> manager;
      UINT token = 0;
      Size chosen;
      std::string measured;
      if (count == 0) refuse(c, "This PC has no hardware H.264 encoder, which video recording needs.");
      else if (FAILED(MFCreateDXGIDeviceManager(&token, &manager)) || FAILED(manager->ResetDevice(c.device.Get(), token))) refuse(c, "The GPU could not be shared with the video encoder.");
      else {
        for (const Size size : c.candidates) {
          double fps = 0;
          std::string why;
          const bool ok = measure(c.device.Get(), manager.Get(), c.path + L".probe" + std::to_wstring(GetCurrentProcessId()) + L"-" + std::to_wstring(GetTickCount64()), size, &fps, &why);
          char text[32];
          snprintf(text, sizeof text, "%.0f", fps);
          measured += (measured.empty() ? "" : "; ") + (ok ? "" + std::string(text) + " frames/s at " + pixels(size) : why);
          LOGI("[host] video admission %s: %s", pixels(size).c_str(), ok ? text : why.c_str());
          if (ok && fps >= kFps) { chosen = size; break; }
          { std::lock_guard<std::mutex> hold(c.lock); if (c.closing) break; }
        }
        if (chosen.width == 0) refuse(c, "The hardware encoder cannot keep up here: " + measured + " (needs " + std::to_string(kFps) + ").");
      }
      if (chosen.width) {
        pool = std::make_shared<Pool>();
        D3D11_TEXTURE2D_DESC desc{};
        desc.Width = chosen.width;
        desc.Height = chosen.height;
        desc.MipLevels = desc.ArraySize = 1;
        desc.Format = DXGI_FORMAT_NV12;
        desc.SampleDesc = {1, 0};
        desc.BindFlags = D3D11_BIND_RENDER_TARGET;
        for (size_t i = 0; i < kPoolSize && reason.empty(); i++) {
          ComPtr<ID3D11Texture2D> texture;
          const HRESULT hr = c.device->CreateTexture2D(&desc, nullptr, &texture);
          if (FAILED(hr)) { reason = "The GPU could not make the encoder surfaces (" + hex(hr) + ")."; break; }
          pool->textures.push_back(texture);
          pool->refs.push_back(0);
          pool->freeList.push_back(static_cast<int>(i));
        }
        const int bitrate = bitrateFor(chosen.width, chosen.height);
        if (reason.empty() && !openSink(&sink, c.path, chosen, bitrate, manager.Get(), &reason)) {
          std::string ignored;
          closeSink(&sink, &ignored);
          if (sink.created) DeleteFileW(c.path.c_str());
        }
        bool stoppedFirst = false;
        { std::lock_guard<std::mutex> hold(c.lock); stoppedFirst = c.closing; }
        if (!reason.empty()) refuse(c, reason);
        else {
          {
            std::lock_guard<std::mutex> hold(c.lock);
            c.pool = pool;
            c.coded = chosen;
            c.event.kind = Event::Started;
            c.event.size = chosen;
            c.event.bitrate = bitrate;
            c.event.paired = !(chosen == c.source);
            c.eventReady = true;
            c.admitted = true;
          }
          LOGI("[host] video %s at %d Mb/s, hardware encoder%s", pixels(chosen).c_str(), bitrate / 1000000, stoppedFirst ? " (stopped while opening)" : "");
          for (;;) {
            Recorder::Core::Job job{};
            bool last = false;
            {
              std::unique_lock<std::mutex> hold(c.lock);
              c.wake.wait(hold, [&] { return c.closing || !c.queue.empty(); });
              if (c.queue.empty()) last = true;
              else { job = c.queue.front(); c.queue.pop_front(); }
            }
            if (last) break;
            std::string why;
            if (!c.failed) {
              { std::lock_guard<std::mutex> hold(c.lock); if (c.firstMs < 0) c.firstMs = job.timeMs; }
              // The converter's work was submitted on the app's context; the encoder reads the surface only once the GPU has finished it.
              if (!waitConverted(c.device.Get(), job.converted.Get())) { { std::lock_guard<std::mutex> hold(c.lock); c.failure = "The GPU did not finish converting a frame in time."; c.failed = true; } pool->drop(job.index); continue; }
              ComPtr<IMFSample> sample = surfaceSample(pool->textures[job.index].Get(), chosen, static_cast<LONGLONG>((job.timeMs - c.firstMs) * 10000.0), pool, job.index, &why);
              const HRESULT hr = sample ? sink.writer->WriteSample(sink.index, sample.Get()) : E_FAIL;
              if (SUCCEEDED(hr)) {
                if (held >= 0) pool->drop(held);
                pool->add(job.index);
                held = job.index;
                std::lock_guard<std::mutex> hold(c.lock);
                c.lastMs = job.timeMs;
                c.frames++;
              } else {
                std::lock_guard<std::mutex> hold(c.lock);
                c.failure = why.empty() ? writeFailure(hr) : why;
                c.failed = true;
              }
            }
            pool->drop(job.index);
          }
          // A page that did not change since its last picture is held to the stop, so the clip lasts as long as it was watched.
          std::string why;
          if (!c.failed && held >= 0 && c.stopMs - c.lastMs > 1000.0 / kFps * 1.5) {
            ComPtr<IMFSample> sample = surfaceSample(pool->textures[held].Get(), chosen, static_cast<LONGLONG>((c.stopMs - c.firstMs) * 10000.0), pool, held, &why);
            const HRESULT hr = sample ? sink.writer->WriteSample(sink.index, sample.Get()) : E_FAIL;
            if (SUCCEEDED(hr)) { std::lock_guard<std::mutex> hold(c.lock); c.lastMs = c.stopMs; c.frames++; }
            else { std::lock_guard<std::mutex> hold(c.lock); c.failure = why.empty() ? writeFailure(hr) : why; c.failed = true; }
          }
          std::string closeWhy;
          const bool closed = closeSink(&sink, &closeWhy);
          // A clip whose first real page frame never converted is not a recording: nothing of it stays behind.
          if (!c.proven && sink.created) DeleteFileW(c.path.c_str());
          {
            std::lock_guard<std::mutex> hold(c.lock);
            c.finished = closed;
            if (!closed && !c.failed) { c.failure = closeWhy; c.failed = true; }
          }
          if (held >= 0) pool->drop(held);
        }
      }
    }
  }
  { std::lock_guard<std::mutex> hold(c.lock); c.done = true; }
  c.wake.notify_all();
}

}  // namespace

// Render-thread state: the GPU converter from the page texture to encoder surfaces.
struct Recorder::Gpu {
  ComPtr<ID3D11VideoDevice> videoDevice;
  ComPtr<ID3D11VideoContext> videoContext;
  ComPtr<ID3D11VideoProcessorEnumerator> enumerator;
  ComPtr<ID3D11VideoProcessor> processor;
  ComPtr<ID3D11VideoProcessorInputView> input;
  ID3D11Texture2D* inputFor = nullptr;
  std::vector<ComPtr<ID3D11VideoProcessorOutputView>> outputs;
  Size coded, sourceSize;
  DXGI_FORMAT format = DXGI_FORMAT_UNKNOWN;
  // The page texture is bound only for shading, which a video processor cannot read; a GPU-only copy bound for rendering can be.
  ComPtr<ID3D11Texture2D> staged;
  std::vector<ComPtr<ID3D11Query>> queries;

  bool prepare(const Tap& tap, Size source, Size coded_, DXGI_FORMAT pageFormat, size_t surfaces, std::string* why) {
    if (processor && coded == coded_ && sourceSize == source && format == pageFormat) return true;
    processor.Reset();
    staged.Reset();
    queries.assign(surfaces, nullptr);
    enumerator.Reset();
    input.Reset();
    inputFor = nullptr;
    outputs.assign(surfaces, nullptr);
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
    // Page pixels are full-range RGB; the clip is limited-range BT.709, as its media type declares.
    D3D11_VIDEO_PROCESSOR_COLOR_SPACE rgb{}, yuv{};
    rgb.RGB_Range = 0;
    yuv.YCbCr_Matrix = 1;
    yuv.Nominal_Range = D3D11_VIDEO_PROCESSOR_NOMINAL_RANGE_16_235;
    videoContext->VideoProcessorSetStreamColorSpace(processor.Get(), 0, &rgb);
    videoContext->VideoProcessorSetOutputColorSpace(processor.Get(), &yuv);
    videoContext->VideoProcessorSetStreamFrameFormat(processor.Get(), 0, D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE);
    D3D11_VIDEO_COLOR black{};
    black.YCbCr = {16.0f / 255, 0.5f, 0.5f, 1.0f};
    videoContext->VideoProcessorSetOutputBackgroundColor(processor.Get(), TRUE, &black);
    D3D11_TEXTURE2D_DESC copy{};
    copy.Width = source.width;
    copy.Height = source.height;
    copy.MipLevels = copy.ArraySize = 1;
    copy.Format = pageFormat;
    copy.SampleDesc = {1, 0};
    copy.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
    if (FAILED(tap.device->CreateTexture2D(&copy, nullptr, &staged))) { *why = "The GPU could not make a copy of the page that its video processor can read."; processor.Reset(); return false; }
    coded = coded_;
    sourceSize = source;
    format = pageFormat;
    return true;
  }

  // One blit per eye into its own cell of the surface, or one blit of the whole page at its own size.
  bool blit(const Tap& tap, Size source, bool paired, ID3D11Texture2D* surface, size_t slot, std::string* why) {
    {
      // Only the source-sized top-left area is the page's picture; the copy stays on the GPU.
      const D3D11_BOX area{0, 0, 0, static_cast<UINT>(source.width), static_cast<UINT>(source.height), 1};
      tap.context->CopySubresourceRegion(staged.Get(), 0, 0, 0, 0, tap.page, 0, &area);
    }
    if (inputFor != staged.Get()) {
      input.Reset();
      D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC view{};
      view.ViewDimension = D3D11_VPIV_DIMENSION_TEXTURE2D;
      if (FAILED(videoDevice->CreateVideoProcessorInputView(staged.Get(), enumerator.Get(), &view, &input))) { *why = "The page could not be read by the video processor."; return false; }
      inputFor = staged.Get();
    }
    if (!outputs[slot]) {
      D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC view{};
      view.ViewDimension = D3D11_VPOV_DIMENSION_TEXTURE2D;
      if (FAILED(videoDevice->CreateVideoProcessorOutputView(surface, enumerator.Get(), &view, &outputs[slot]))) { *why = "The encoder surface could not be written by the video processor."; return false; }
    }
    struct Cell { RECT from, cell, to; };
    std::vector<Cell> cells;
    if (!paired) {
      const RECT whole{0, 0, source.width, source.height}, out{0, 0, coded.width, coded.height};
      cells.push_back({whole, out, out});
    } else {
      const int eyeWidth = source.width / 2;
      const double scale = (std::min)(double(kPresetEyeWidth) / eyeWidth, double(kPresetEyeHeight) / source.height);
      const int w = (std::min)(kPresetEyeWidth, (static_cast<int>(std::lround(eyeWidth * scale)) + 1) & ~1);
      const int h = (std::min)(kPresetEyeHeight, (static_cast<int>(std::lround(source.height * scale)) + 1) & ~1);
      for (int eye = 0; eye < 2; eye++) {
        const int x = eye * kPresetEyeWidth;
        const int dx = x + (kPresetEyeWidth - w) / 2, dy = (kPresetEyeHeight - h) / 2;
        cells.push_back({{eye * eyeWidth, 0, (eye + 1) * eyeWidth, source.height}, {x, 0, x + kPresetEyeWidth, kPresetEyeHeight}, {dx, dy, dx + w, dy + h}});
      }
    }
    for (const Cell& c : cells) {
      videoContext->VideoProcessorSetStreamSourceRect(processor.Get(), 0, TRUE, &c.from);
      videoContext->VideoProcessorSetStreamDestRect(processor.Get(), 0, TRUE, &c.to);
      videoContext->VideoProcessorSetOutputTargetRect(processor.Get(), TRUE, &c.cell);
      D3D11_VIDEO_PROCESSOR_STREAM stream{};
      stream.Enable = TRUE;
      stream.pInputSurface = input.Get();
      const HRESULT hr = videoContext->VideoProcessorBlt(processor.Get(), outputs[slot].Get(), 0, 1, &stream);
      if (FAILED(hr)) { *why = "The page could not be converted to an encoder frame (" + hex(hr) + ")."; return false; }
    }
    if (!queries[slot]) {
      D3D11_QUERY_DESC q{};
      q.Query = D3D11_QUERY_EVENT;
      if (FAILED(tap.device->CreateQuery(&q, &queries[slot]))) { *why = "The GPU could not track the converted frame."; return false; }
    }
    tap.context->End(queries[slot].Get());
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

bool Recorder::start(const std::wstring& path, ID3D11Device* device, int pageWidth, int pageHeight, bool stereo, std::string* reason) {
  if (core_) { *reason = "A video is already recording."; return false; }
  *reason = admit(pageWidth, pageHeight, stereo);
  if (!reason->empty()) return false;
  if (!device) { *reason = "The app has no GPU device to record from."; return false; }
  if (GetFileAttributesW(path.c_str()) != INVALID_FILE_ATTRIBUTES) { *reason = "A video with that name already exists."; return false; }
  ComPtr<ID3D11Multithread> threads;
  if (FAILED(device->QueryInterface(IID_PPV_ARGS(&threads)))) { *reason = "The GPU device cannot be shared with the video encoder."; return false; }
  threads->SetMultithreadProtected(TRUE);  // the encoder uses the app's device from its own thread
  auto core = std::make_shared<Core>();
  core->path = path;
  core->device = device;
  core->stereo = stereo;
  core->source = fitSize(pageWidth, pageHeight, stereo);
  core->candidates = candidateSizes(pageWidth, pageHeight, stereo);
  core->started = true;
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

bool Recorder::poll(Event* event) {
  if (!core_) return false;
  Core& c = *core_;
  std::unique_lock<std::mutex> hold(c.lock);
  if (c.eventReady) { c.eventReady = false; *event = c.event; return true; }
  if (!stopAsked_) return false;
  const bool late = Clock::now() - *stopAsked_ > std::chrono::milliseconds(kStopWaitMs);
  if (!c.done && !late) return false;
  *event = Event();
  event->kind = Event::Stopped;
  Result& result = event->result;
  result.width = c.coded.width;
  result.height = c.coded.height;
  result.frames = c.frames;
  result.dropped = c.dropped;
  result.durationMs = c.lastMs >= 0 ? c.lastMs - c.firstMs + 1000.0 / kFps : 0;
  result.pending = !c.done;
  if (!c.done) result.reason = "The video encoder is still finishing the file; it is kept and will be recovered.";
  else if (c.failed) result.reason = c.failure;
  else if (!c.admitted) result.reason = "The recording stopped before an encoder was ready.";
  else if (c.frames == 0) result.reason = "No frame arrived before the recording stopped.";
  else result.ok = c.finished;
  const bool done = c.done;
  hold.unlock();
  stopAsked_.reset();
  if (done) {
    if (c.worker.joinable()) c.worker.join();
    core_.reset();
    gpu_ = std::make_unique<Gpu>();
  }
  return true;
}

bool Recorder::proven() const { return core_ && core_->proven; }

bool Recorder::finished() const { if (!core_) return true; std::lock_guard<std::mutex> hold(core_->lock); return core_->done; }

void Recorder::abandon() { abandoned_ = true; }

bool Recorder::active() const { return core_ && core_->started && !core_->failed; }

bool Recorder::write(const Tap& tap, std::string* reason) {
  if (!core_) { *reason = "The recording is not running."; return false; }
  Core& c = *core_;
  if (c.failed) { std::lock_guard<std::mutex> hold(c.lock); *reason = c.failure; return false; }
  if (!c.admitted) return true;  // the encoder is still being measured; the first frames are not wanted yet
  D3D11_TEXTURE2D_DESC page{};
  tap.page->GetDesc(&page);
  if (!(fitSize(static_cast<int>(page.Width), static_cast<int>(page.Height), c.stereo) == c.source)) { *reason = "The app's size changed while recording."; return false; }
  if (queuedMs_ >= 0 && tap.timeMs - queuedMs_ < 1000.0 / kFps * 0.9) return true;
  std::shared_ptr<Pool> pool;
  Size coded;
  { std::lock_guard<std::mutex> hold(c.lock); pool = c.pool; coded = c.coded; }
  const int slot = pool->take();
  if (slot < 0) { c.dropped++; return true; }
  std::string why;
  if (!gpu_->prepare(tap, c.source, coded, page.Format, pool->textures.size(), &why) || !gpu_->blit(tap, c.source, !(coded == c.source), pool->textures[slot].Get(), static_cast<size_t>(slot), &why)) {
    pool->drop(slot);
    std::lock_guard<std::mutex> hold(c.lock);
    c.failure = why;
    c.failed = true;
    *reason = why;
    return false;
  }
  queuedMs_ = tap.timeMs;
  { std::lock_guard<std::mutex> hold(c.lock); c.queue.push_back({slot, tap.timeMs, gpu_->queries[static_cast<size_t>(slot)]}); }
  c.proven = true;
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

Result Recorder::stop(double timeMs) {
  if (!core_) { Result none; none.reason = "The recording was not started."; return none; }
  requestStop(timeMs);
  Event event;
  while (!(poll(&event) && event.kind == Event::Stopped)) std::this_thread::sleep_for(std::chrono::milliseconds(2));
  return event.result;
}

// ---- Offline export of a finished clip --------------------------------------------------------------------------------

struct BgraWriter::Impl {
  ComPtr<IMFSinkWriter> writer;
  ComPtr<IMFByteStream> stream;
  DWORD index = 0;
  int width = 0, height = 0;
  bool created = false;
  std::wstring path;
};

BgraWriter::BgraWriter() : impl_(std::make_unique<Impl>()) {}
BgraWriter::~BgraWriter() {
  if (impl_->writer) impl_->writer.Reset();
  if (impl_->stream) impl_->stream->Close();
}

bool BgraWriter::open(const std::wstring& path, int width, int height, std::string* reason) {
  if (openInner(path, width, height, reason)) return true;
  // A file this call created is removed again; one that already existed is never touched.
  if (impl_->created) {
    impl_->writer.Reset();
    if (impl_->stream) impl_->stream->Close();
    impl_->stream.Reset();
    DeleteFileW(path.c_str());
  }
  return false;
}

bool BgraWriter::openInner(const std::wstring& path, int width, int height, std::string* reason) {
  Impl& s = *impl_;
  s.path = path;
  s.width = width;
  s.height = height;
  HRESULT hr = MFCreateFile(MF_ACCESSMODE_WRITE, MF_OPENMODE_FAIL_IF_EXIST, MF_FILEFLAGS_NONE, path.c_str(), &s.stream);
  if (FAILED(hr)) { *reason = hr == HRESULT_FROM_WIN32(ERROR_FILE_EXISTS) ? "A video with that name already exists." : "The video file could not be created (" + hex(hr) + ")."; return false; }
  s.created = true;
  ComPtr<IMFAttributes> attributes;
  if (FAILED(MFCreateAttributes(&attributes, 3))) { *reason = "Media Foundation could not start."; return false; }
  attributes->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, TRUE);
  attributes->SetGUID(MF_TRANSCODE_CONTAINERTYPE, MFTranscodeContainerType_FMPEG4);
  hr = MFCreateSinkWriterFromURL(nullptr, s.stream.Get(), attributes.Get(), &s.writer);
  if (FAILED(hr)) { *reason = "The video writer could not be created (" + hex(hr) + ")."; return false; }
  ComPtr<IMFMediaType> out, in;
  if (FAILED(MFCreateMediaType(&out)) || FAILED(MFCreateMediaType(&in))) { *reason = "Media Foundation could not start."; return false; }
  out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  out->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
  out->SetUINT32(MF_MT_AVG_BITRATE, bitrateFor(width, height));
  out->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
  out->SetUINT32(MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High);
  MFSetAttributeSize(out.Get(), MF_MT_FRAME_SIZE, width, height);
  MFSetAttributeRatio(out.Get(), MF_MT_FRAME_RATE, kFps, 1);
  MFSetAttributeRatio(out.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
  hr = s.writer->AddStream(out.Get(), &s.index);
  if (FAILED(hr)) { *reason = "No H.264 encoder is available on this PC (" + hex(hr) + ")."; return false; }
  in->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  in->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
  in->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
  in->SetUINT32(MF_MT_DEFAULT_STRIDE, static_cast<UINT32>(width * 4));  // positive: rows top-down
  MFSetAttributeSize(in.Get(), MF_MT_FRAME_SIZE, width, height);
  MFSetAttributeRatio(in.Get(), MF_MT_FRAME_RATE, kFps, 1);
  MFSetAttributeRatio(in.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
  hr = s.writer->SetInputMediaType(s.index, in.Get(), nullptr);
  if (FAILED(hr)) { *reason = "No H.264 encoder on this PC takes a " + std::to_string(width) + " x " + std::to_string(height) + " frame (" + hex(hr) + ")."; return false; }
  hr = s.writer->BeginWriting();
  if (FAILED(hr)) { *reason = "The H.264 encoder would not start (" + hex(hr) + ")."; return false; }
  return true;
}

bool BgraWriter::write(const uint8_t* bgra, int64_t time100ns, int64_t duration100ns, std::string* reason) {
  Impl& s = *impl_;
  const DWORD bytes = static_cast<DWORD>(s.width) * 4 * s.height;
  ComPtr<IMFMediaBuffer> buffer;
  BYTE* out = nullptr;
  if (FAILED(MFCreateMemoryBuffer(bytes, &buffer)) || FAILED(buffer->Lock(&out, nullptr, nullptr))) { *reason = "Out of memory while exporting."; return false; }
  memcpy(out, bgra, bytes);
  buffer->Unlock();
  buffer->SetCurrentLength(bytes);
  ComPtr<IMFSample> sample;
  if (FAILED(MFCreateSample(&sample)) || FAILED(sample->AddBuffer(buffer.Get())) || FAILED(sample->SetSampleTime(time100ns)) || FAILED(sample->SetSampleDuration(duration100ns))) { *reason = "Out of memory while exporting."; return false; }
  const HRESULT hr = s.writer->WriteSample(s.index, sample.Get());
  if (FAILED(hr)) { *reason = writeFailure(hr); return false; }
  return true;
}

bool BgraWriter::finish(std::string* reason) {
  Impl& s = *impl_;
  const HRESULT hr = s.writer ? s.writer->Finalize() : E_FAIL;
  s.writer.Reset();
  if (s.stream) s.stream->Close();
  s.stream.Reset();
  if (FAILED(hr)) { *reason = "The video file could not be finished (" + hex(hr) + ")."; return false; }
  return true;
}

bool exportEye(const std::wstring& input, const std::wstring& output, bool rightEye, std::string* reason, int timeoutMs) {
  ComScope com;
  if (!com.usable()) { *reason = "COM could not start (" + hex(com.hr) + ")."; return false; }
  MfScope mf;
  if (!mf.usable()) { *reason = "Media Foundation could not start (" + hex(mf.hr) + ")."; return false; }
  const auto deadline = Clock::now() + std::chrono::milliseconds(timeoutMs);
  ComPtr<IMFAttributes> attributes;
  MFCreateAttributes(&attributes, 1);
  attributes->SetUINT32(MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE);
  ComPtr<IMFSourceReader> reader;
  if (FAILED(MFCreateSourceReaderFromURL(input.c_str(), attributes.Get(), &reader))) { *reason = "The video could not be opened."; return false; }
  const DWORD video = static_cast<DWORD>(MF_SOURCE_READER_FIRST_VIDEO_STREAM);
  reader->SetStreamSelection(static_cast<DWORD>(MF_SOURCE_READER_ALL_STREAMS), FALSE);
  reader->SetStreamSelection(video, TRUE);
  ComPtr<IMFMediaType> native;
  UINT32 width = 0, height = 0;
  if (FAILED(reader->GetNativeMediaType(video, 0, &native)) || FAILED(MFGetAttributeSize(native.Get(), MF_MT_FRAME_SIZE, &width, &height)) || width < 32 || height < 16) {
    *reason = "The video has no picture to export.";
    return false;
  }
  if (width % 4 != 0) { *reason = "The video is not a side-by-side pair of whole-pixel eyes."; return false; }
  ComPtr<IMFMediaType> want;
  MFCreateMediaType(&want);
  want->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  want->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
  if (FAILED(reader->SetCurrentMediaType(video, nullptr, want.Get()))) { *reason = "The video could not be decoded to pictures."; return false; }
  // The layout the decoder really negotiated, read again after every type change: only these sizes and this stride are trusted.
  LONG stride = 0;
  const auto negotiated = [&](std::string* why) {
    ComPtr<IMFMediaType> got;
    GUID subtype{};
    UINT32 w = 0, h = 0;
    if (FAILED(reader->GetCurrentMediaType(video, &got)) || FAILED(got->GetGUID(MF_MT_SUBTYPE, &subtype)) || FAILED(MFGetAttributeSize(got.Get(), MF_MT_FRAME_SIZE, &w, &h))) { *why = "The video's decoded format could not be read."; return false; }
    if (subtype != MFVideoFormat_RGB32 || w != width || h != height) { *why = "The video changed size or format while it played."; return false; }
    LONG next = 0;
    if (FAILED(MFGetStrideForBitmapInfoHeader(subtype.Data1, w, &next))) next = static_cast<LONG>(w * 4);
    stride = static_cast<LONG>(static_cast<INT32>(MFGetAttributeUINT32(got.Get(), MF_MT_DEFAULT_STRIDE, static_cast<UINT32>(next))));
    return true;
  };
  std::string why;
  if (!negotiated(&why)) { *reason = why; return false; }
  const int eye = static_cast<int>(width / 2);
  const int rows = static_cast<int>(height - height % 2);
  BgraWriter writer;
  if (!writer.open(output, eye, rows, &why)) { *reason = why; return false; }
  std::vector<uint8_t> crop(static_cast<size_t>(eye) * 4 * rows);
  uint64_t frames = 0;
  while (why.empty()) {
    if (Clock::now() > deadline) { why = "The export took too long and was stopped."; break; }
    DWORD flags = 0;
    LONGLONG stamp = 0;
    ComPtr<IMFSample> sample;
    const HRESULT hr = reader->ReadSample(video, 0, nullptr, &flags, &stamp, &sample);
    if (FAILED(hr) || (flags & MF_SOURCE_READERF_ERROR)) { why = "The video could not be read (" + hex(hr) + ")."; break; }
    if (flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) if (!negotiated(&why)) break;
    if (flags & MF_SOURCE_READERF_ENDOFSTREAM) break;
    if (!sample) continue;  // a gap marker: the next picture's own time keeps the gap
    LONGLONG duration = 0;
    if (FAILED(sample->GetSampleDuration(&duration)) || duration <= 0) duration = kFrame100ns;
    ComPtr<IMFMediaBuffer> buffer;
    if (FAILED(sample->ConvertToContiguousBuffer(&buffer))) { why = "A picture of the video could not be read."; break; }
    ComPtr<IMF2DBuffer> flat;
    BYTE* first = nullptr;
    LONG pitch = stride;
    DWORD length = 0;
    bool locked2D = false;
    if (SUCCEEDED(buffer.As(&flat)) && SUCCEEDED(flat->Lock2D(&first, &pitch))) {
      locked2D = true;  // scanline 0 is the top row; a negative pitch walks up memory
    } else {
      pitch = stride;  // a failed Lock2D may have written its own
      if (FAILED(buffer->Lock(&first, nullptr, &length))) {
        why = "A picture of the video could not be read.";
        break;
      }
    }
    const size_t pitchBytes = static_cast<size_t>(pitch < 0 ? -pitch : pitch);
    const bool exact = pitchBytes >= static_cast<size_t>(width) * 4 && (locked2D || length >= pitchBytes * (height - 1) + static_cast<size_t>(width) * 4);
    if (exact) {
      for (int y = 0; y < rows; y++) {
        const BYTE* row = locked2D ? first + static_cast<ptrdiff_t>(y) * pitch : first + static_cast<size_t>(pitch < 0 ? height - 1 - y : y) * pitchBytes;
        memcpy(crop.data() + static_cast<size_t>(y) * eye * 4, row + (rightEye ? static_cast<size_t>(eye) * 4 : 0), static_cast<size_t>(eye) * 4);
      }
    }
    if (locked2D) flat->Unlock2D(); else buffer->Unlock();
    if (!exact) { why = "A picture of the video is shorter than its size."; break; }
    if (!writer.write(crop.data(), stamp, duration, &why)) break;
    frames++;
  }
  if (why.empty() && frames == 0) why = "The video has no picture to export.";
  std::string finishWhy;
  const bool finished = writer.finish(&finishWhy);
  if (why.empty() && !finished) why = finishWhy;
  if (!why.empty()) { DeleteFileW(output.c_str()); *reason = why; return false; }
  return true;
}

}  // namespace videorec
