#include "video_recorder.h"

#include <windows.h>
#include <mfapi.h>
#include <mferror.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <codecapi.h>
#include <wrl/client.h>

#include <algorithm>
#include <cstdio>
#include <cstring>

#include "log.h"

#pragma comment(lib, "mfplat.lib")
#pragma comment(lib, "mfreadwrite.lib")
#pragma comment(lib, "mfuuid.lib")

using Microsoft::WRL::ComPtr;

namespace videorec {

Size fitSize(int pageWidth, int pageHeight, bool stereo) {
  const int unit = stereo ? 4 : 2;
  return {pageWidth - pageWidth % unit, pageHeight - pageHeight % 2};
}

std::string admit(int pageWidth, int pageHeight, bool stereo) {
  const Size size = fitSize(pageWidth, pageHeight, stereo);
  if (size.width < 16 || size.height < 16) return "The app's page is too small to record.";
  if (size.width > kMaxWidth || size.height > kMaxHeight)
    return "The app's page is " + std::to_string(size.width) + " x " + std::to_string(size.height) + ", larger than the H.264 encoder takes (" + std::to_string(kMaxWidth) + " x " + std::to_string(kMaxHeight) + ").";
  return {};
}

int bitrateFor(int width, int height) {
  const double bits = double(width) * height * kFps * 0.15;
  return int((std::min)(40e6, (std::max)(2e6, bits)));
}

struct Recorder::State {
  ComPtr<IMFSinkWriter> writer;
  DWORD stream = 0;
  bool started = false, mf = false, failed = false, stereo = false;
  Size size;
  int bitrate = 0;
  double firstMs = -1, lastMs = -1;
  uint64_t frames = 0;
  std::vector<uint8_t> last;  // the newest frame as BGRA, repeated at stop
};

Recorder::Recorder() : s_(std::make_unique<State>()) {}
Recorder::~Recorder() {
  if (s_->writer) {
    s_->writer->Finalize();
    s_->writer.Reset();
  }
  if (s_->mf) MFShutdown();
}

bool Recorder::active() const { return s_->started && !s_->failed; }
Size Recorder::size() const { return s_->size; }
int Recorder::bitrate() const { return s_->bitrate; }

static std::string hexResult(HRESULT hr) {
  char text[16];
  snprintf(text, sizeof text, "0x%08lx", static_cast<unsigned long>(hr));
  return text;
}

// One attempt at a writer. `hardware` allows GPU encoders and the video processor that converts RGB32 for them.
static bool openWriter(ComPtr<IMFSinkWriter>* writer, DWORD* stream, const std::wstring& path, Size size, int bitrate, bool hardware, std::string* why) {
  ComPtr<IMFAttributes> attributes;
  if (FAILED(MFCreateAttributes(&attributes, 3))) { *why = "Media Foundation could not start."; return false; }
  attributes->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, hardware ? TRUE : FALSE);
  attributes->SetUINT32(MF_SINK_WRITER_DISABLE_THROTTLING, TRUE);
  attributes->SetGUID(MF_TRANSCODE_CONTAINERTYPE, MFTranscodeContainerType_FMPEG4);
  ComPtr<IMFSinkWriter> next;
  HRESULT hr = MFCreateSinkWriterFromURL(path.c_str(), nullptr, attributes.Get(), &next);
  if (FAILED(hr)) { *why = "The video file could not be created (" + hexResult(hr) + ")."; return false; }
  ComPtr<IMFMediaType> out, in;
  MFCreateMediaType(&out);
  out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  out->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
  out->SetUINT32(MF_MT_AVG_BITRATE, bitrate);
  out->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
  out->SetUINT32(MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High);
  MFSetAttributeSize(out.Get(), MF_MT_FRAME_SIZE, size.width, size.height);
  MFSetAttributeRatio(out.Get(), MF_MT_FRAME_RATE, kFps, 1);
  MFSetAttributeRatio(out.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
  hr = next->AddStream(out.Get(), stream);
  if (FAILED(hr)) { *why = "No H.264 encoder is available on this PC (" + hexResult(hr) + ")."; return false; }
  MFCreateMediaType(&in);
  in->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  in->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
  in->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
  // A positive stride declares the rows top-down, the order of the page texture.
  in->SetUINT32(MF_MT_DEFAULT_STRIDE, static_cast<UINT32>(size.width * 4));
  MFSetAttributeSize(in.Get(), MF_MT_FRAME_SIZE, size.width, size.height);
  MFSetAttributeRatio(in.Get(), MF_MT_FRAME_RATE, kFps, 1);
  MFSetAttributeRatio(in.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
  hr = next->SetInputMediaType(*stream, in.Get(), nullptr);
  if (FAILED(hr)) { *why = "No H.264 encoder on this PC takes a " + std::to_string(size.width) + " x " + std::to_string(size.height) + " frame (" + hexResult(hr) + ")."; return false; }
  hr = next->BeginWriting();
  if (FAILED(hr)) { *why = "The H.264 encoder would not start (" + hexResult(hr) + ")."; return false; }
  *writer = next;
  return true;
}

bool Recorder::start(const std::wstring& path, int pageWidth, int pageHeight, bool stereo, std::string* reason) {
  *s_ = State{};
  *reason = admit(pageWidth, pageHeight, stereo);
  if (!reason->empty()) return false;
  if (FAILED(MFStartup(MF_VERSION, MFSTARTUP_LITE))) { *reason = "Media Foundation could not start."; return false; }
  s_->mf = true;
  s_->size = fitSize(pageWidth, pageHeight, stereo);
  s_->bitrate = bitrateFor(s_->size.width, s_->size.height);
  s_->stereo = stereo;
  std::string why;
  for (const bool hardware : {true, false}) {
    why.clear();
    DeleteFileW(path.c_str());
    if (openWriter(&s_->writer, &s_->stream, path, s_->size, s_->bitrate, hardware, &why)) {
      s_->started = true;
      LOGI("[host] video %dx%d at %d Mb/s, %s encoders", s_->size.width, s_->size.height, s_->bitrate / 1000000, hardware ? "hardware-preferred" : "software");
      return true;
    }
    s_->writer.Reset();
  }
  *reason = why;
  MFShutdown();
  s_->mf = false;
  return false;
}

bool Recorder::write(const uint8_t* pixels, int pitch, int width, int height, bool bgra, double timeMs, std::string* reason) {
  State& s = *s_;
  if (!s.started || s.failed) { *reason = "The recording is not running."; return false; }
  const Size now = fitSize(width, height, s.stereo);
  if (now.width != s.size.width || now.height != s.size.height) {
    *reason = "The app's size changed while recording.";
    return false;
  }
  if (s.lastMs >= 0 && timeMs - s.lastMs < 1000.0 / kFps * 0.9) return true;
  if (s.firstMs < 0) s.firstMs = timeMs;
  const DWORD bytes = static_cast<DWORD>(s.size.width) * 4 * s.size.height;
  ComPtr<IMFMediaBuffer> buffer;
  BYTE* out = nullptr;
  if (FAILED(MFCreateMemoryBuffer(bytes, &buffer)) || FAILED(buffer->Lock(&out, nullptr, nullptr))) {
    s.failed = true;
    *reason = "Out of memory while recording.";
    return false;
  }
  for (int y = 0; y < s.size.height; y++) {
    const uint8_t* row = pixels + static_cast<size_t>(y) * pitch;
    uint8_t* dest = out + static_cast<size_t>(y) * s.size.width * 4;
    if (bgra) memcpy(dest, row, static_cast<size_t>(s.size.width) * 4);
    else for (int x = 0; x < s.size.width; x++) { dest[x * 4] = row[x * 4 + 2]; dest[x * 4 + 1] = row[x * 4 + 1]; dest[x * 4 + 2] = row[x * 4]; dest[x * 4 + 3] = 255; }
  }
  s.last.assign(out, out + bytes);
  buffer->Unlock();
  buffer->SetCurrentLength(bytes);
  ComPtr<IMFSample> sample;
  MFCreateSample(&sample);
  sample->AddBuffer(buffer.Get());
  sample->SetSampleTime(static_cast<LONGLONG>((timeMs - s.firstMs) * 10000.0));
  sample->SetSampleDuration(10000000LL / kFps);
  const HRESULT hr = s.writer->WriteSample(s.stream, sample.Get());
  if (FAILED(hr)) {
    s.failed = true;
    *reason = hr == HRESULT_FROM_WIN32(ERROR_DISK_FULL) || hr == HRESULT_FROM_WIN32(ERROR_HANDLE_DISK_FULL) ? "The disk is full." : "The video could not be written (" + hexResult(hr) + ").";
    return false;
  }
  s.lastMs = timeMs;
  s.frames++;
  return true;
}

Result Recorder::stop(double timeMs) {
  State& s = *s_;
  Result result;
  result.width = s.size.width;
  result.height = s.size.height;
  if (!s.started) { result.reason = "The recording was not started."; return result; }
  if (!s.failed && !s.last.empty() && timeMs - s.lastMs > 1000.0 / kFps * 1.5) {
    std::string ignored;
    // The repeat takes the same path as any frame, so its time and errors are handled once.
    write(s.last.data(), s.size.width * 4, s.size.width, s.size.height, true, timeMs, &ignored);
  }
  const HRESULT hr = s.writer ? s.writer->Finalize() : E_FAIL;
  s.writer.Reset();
  s.started = false;
  result.frames = s.frames;
  result.durationMs = s.lastMs >= 0 ? s.lastMs - s.firstMs + 1000.0 / kFps : 0;
  result.ok = SUCCEEDED(hr) && s.frames > 0;
  if (!result.ok) result.reason = s.frames == 0 ? "No frame arrived before the recording stopped." : "The video file could not be finished (" + hexResult(hr) + ").";
  if (s.mf) { MFShutdown(); s.mf = false; }
  return result;
}

}  // namespace videorec
