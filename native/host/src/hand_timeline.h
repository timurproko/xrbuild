#pragma once
// Numeric-only, fixed-capacity diagnostic. Producers never wait for the drain.
#include <windows.h>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <sstream>
#include <string_view>
#include <iomanip>
#include <locale>
#include <memory>
#include <mutex>
#include <thread>
#include <vector>

#include "xrb_plugin.h"

namespace handtimeline {
// On disk: [kind, a, b, c, d, qpcMs, endOrTargetMs], and a wrist kind adds its x, y, z in micrometres. See docs/debug.md.
enum Kind : uint32_t { paint = 1, copy, complete, present, sync, camera, member, inference, raw, wire, admit, draw, sample, anchor, direct, pageIpc, drawnWrist, poseWrist, limit };
struct Event { Kind kind; uint32_t a, b, c, d; double at, end = 0; int32_t um[3] = {}; };
// A 60 s capture with tracking at 60 fps holds about 60,000 timing records before any wrist record.
constexpr size_t capacity = 131072;
constexpr auto duration = std::chrono::seconds(60);
constexpr bool positioned(Kind kind) { return kind == drawnWrist || kind == poseWrist; }

class Buffer {
 public:
  explicit Buffer(size_t max = capacity) : max_(max) { records_.reserve(max); }
  bool active() const { return active_.load(std::memory_order_relaxed); }
  void drop(Kind kind) { ++drops_[kind]; }
  // Page IPC has no end-of-stream acknowledgement. Set this before admitting
  // the bridge, not merely when an overflow notification reaches the browser.
  void markPageTailUnknown() { pageTailUnknown_ = true; }
  bool pageTailUnknown() const { return pageTailUnknown_.load(); }
  void put(Event e) noexcept {
    if (!active()) return;
    if (!std::isfinite(e.at) || !std::isfinite(e.end) || e.at < 0 || e.end < 0) { drop(e.kind); return; }
    std::unique_lock lock(gate_, std::try_to_lock);
    if (!lock.owns_lock()) { if (active()) drop(e.kind); return; }
    if (!active()) return;
    if (records_.size() == max_) { drop(e.kind); return; }
    records_.push_back(e);
  }
  std::vector<Event> finish() {
    active_ = false;
    std::lock_guard lock(gate_);
    return std::move(records_);
  }
  uint32_t drops(Kind kind) const { return drops_[kind].load(); }
 private:
  std::atomic<bool> active_{true}, pageTailUnknown_{false};
  std::mutex gate_;
  std::array<std::atomic<uint32_t>, limit> drops_{};
  size_t max_;
  std::vector<Event> records_;
};

// Send just one overflow notification; the number of unreported page events is unknown.
class PageQuota {
 public:
  enum Result { data, unknownTail, discard };
  bool exhausted() const { return sent_ > maxRecords; }
  Result next() { return exhausted() ? discard : sent_++ < maxRecords ? data : unknownTail; }
  static constexpr uint32_t maxRecords = 65536;
 private:
  uint32_t sent_ = 0;
};

// A page sends kind, id, related, detail, at and end, and a wrist kind also its x, y, z in panel metres. The wrist is
// the only joint a page may send.
constexpr double maxWristMetres = 100;
inline bool validPageRecord(const double* n, size_t fields) {
  if (fields != 6 && fields != 9) return false;
  for (size_t i = 0; i < fields; ++i) {
    if (!std::isfinite(n[i])) return false;
    if (i < 6 && n[i] < 0) return false;
    if (i < 4 && (n[i] > UINT32_MAX || std::floor(n[i]) != n[i])) return false;
    if (i >= 6 && std::abs(n[i]) > maxWristMetres) return false;
  }
  const auto kind = [](Kind k) { return static_cast<double>(k); };
  const bool wrist = n[0] == kind(drawnWrist) || n[0] == kind(poseWrist);
  return n[1] != 0 && (fields == 9 ? wrist : n[0] >= kind(admit) && n[0] <= kind(direct));
}
inline Event pageEvent(uint32_t document, const double* n, size_t fields) {
  Event e{static_cast<Kind>(n[0]), document, static_cast<uint32_t>(n[1]), static_cast<uint32_t>(n[2]), static_cast<uint32_t>(n[3]), n[4], n[5]};
  if (fields == 9) for (size_t i = 0; i < 3; ++i) e.um[i] = static_cast<int32_t>(std::lround(n[6 + i] * 1e6));
  return e;
}

inline void writeEvent(std::ostream& out, const Event& e) {
  out << '[' << e.kind << ',' << e.a << ',' << e.b << ',' << e.c << ',' << e.d << ',' << e.at << ',' << e.end;
  if (positioned(e.kind)) out << ',' << e.um[0] << ',' << e.um[1] << ',' << e.um[2];
  out << ']';
}

inline void providerTiming(Buffer& buffer, uint32_t source, const XrbHandTimingV1& e) noexcept {
  switch (e.kind) {
    case XRB_HAND_TIMING_CAMERA:
      if (e.camera < 32 && e.frame_id) buffer.put({camera, source, e.camera, e.frame_id, 0, e.time_ms});
      else buffer.drop(camera);
      break;
    case XRB_HAND_TIMING_MEMBER:
      if (e.camera < 32 && e.frame_id && e.set_id) buffer.put({member, source, e.set_id, e.camera, e.frame_id, e.time_ms});
      else buffer.drop(member);
      break;
    case XRB_HAND_TIMING_INFERENCE:
      if (e.set_id && e.end_ms >= e.time_ms) buffer.put({inference, source, e.set_id, 0, 0, e.time_ms, e.end_ms});
      else buffer.drop(inference);
      break;
  }
}

// The current texture may contain pixels from multiple paints after an overlap copy.
struct ImageCopy {
  uint32_t id = 0;
  bool whole = false;
  static ImageCopy submitted(uint32_t id, unsigned sourceW, unsigned sourceH, unsigned pageW, unsigned pageH) {
    return {id, sourceW >= pageW && sourceH >= pageH};
  }
};

// DXGI returns a count, not the ID of the most recent attempted Present.
class PresentMatches {
 public:
  void present(uint32_t count, uint32_t id) {
    if (count <= latest_) return;
    latest_ = count;
    entries_[count % entries_.size()] = {count, id};
  }
  uint32_t take(uint32_t count) {
    auto& e = entries_[count % entries_.size()];
    if (!count || e.count != count) return 0;
    const auto id = e.id;
    e = {};
    return id;
  }
  void disjoint() { entries_.fill({}); }
 private:
  struct Entry { uint32_t count = 0, id = 0; };
  std::array<Entry, 128> entries_{};
  uint32_t latest_ = 0;
};

inline bool validTicket(std::wstring_view id) {
  return id.size() == 32 && id.find_first_not_of(L"0123456789abcdef") == std::wstring_view::npos;
}

class FileHandle {
 public:
  explicit FileHandle(HANDLE h) : h_(h) {}
  ~FileHandle() { if (*this) CloseHandle(h_); }
  FileHandle(const FileHandle&) = delete;
  explicit operator bool() const { return h_ != INVALID_HANDLE_VALUE; }
  HANDLE get() const { return h_; }
 private:
  HANDLE h_;
};

inline bool localDosDirectory(const std::filesystem::path& dir) {
  const auto native = dir.native();
  if (native.size() < 3 || native.size() > 900 || native[1] != L':' || native[2] != L'\\' || native.find(L':', 2) != std::wstring::npos ||
      dir.lexically_normal() != dir || GetDriveTypeW(native.substr(0, 3).c_str()) != DRIVE_FIXED) return false;
  return true;
}

// Pin a real local directory, refusing namespace paths, links (including ancestors),
// and short aliases. The handle does not grant delete sharing during publication.
inline bool isExactDirectory(HANDLE handle, const std::filesystem::path& expected) {
  FILE_ATTRIBUTE_TAG_INFO info{};
  if (!GetFileInformationByHandleEx(handle, FileAttributeTagInfo, &info, sizeof(info)) ||
      !(info.FileAttributes & FILE_ATTRIBUTE_DIRECTORY) || (info.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT)) return false;
  wchar_t final[1024]{};
  const DWORD len = GetFinalPathNameByHandleW(handle, final, _countof(final), FILE_NAME_NORMALIZED | VOLUME_NAME_DOS);
  return len > 4 && len < _countof(final) && std::wstring_view(final, 4) == L"\\\\?\\" && _wcsicmp(final + 4, expected.c_str()) == 0;
}

inline bool publishFile(const std::filesystem::path& root, std::wstring_view ticket, std::string_view bytes, const std::atomic<bool>& cancel) {
  if (cancel || !validTicket(ticket) || !localDosDirectory(root) || bytes.size() > 12 * 1024 * 1024) return false;
  constexpr DWORD dirFlags = FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT;
  FileHandle base(CreateFileW(root.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, dirFlags, nullptr));
  if (!base || !isExactDirectory(base.get(), root) || cancel) return false;
  auto dir = root / (L"hand-timeline-" + std::wstring(ticket));
  if (!CreateDirectoryW(dir.c_str(), nullptr)) return false; // Existing directories never become ours.
  FileHandle owned(CreateFileW(dir.c_str(), FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, dirFlags, nullptr));
  if (!owned || !isExactDirectory(owned.get(), dir) || cancel) return false;
  const auto temp = dir / (L"pending-" + std::wstring(ticket));
  FileHandle file(CreateFileW(temp.c_str(), GENERIC_WRITE | DELETE, 0, nullptr, CREATE_NEW, FILE_FLAG_OPEN_REPARSE_POINT, nullptr));
  if (!file || GetFileType(file.get()) != FILE_TYPE_DISK) return false;
  DWORD written = 0;
  bool ok = !cancel && WriteFile(file.get(), bytes.data(), static_cast<DWORD>(bytes.size()), &written, nullptr) && written == bytes.size();
  if (ok && !cancel) {
    // Rename the open file (not a replaceable path), in the same pinned directory.
    struct Rename { FILE_RENAME_INFO data; wchar_t space[1024]; } rename{};
    const auto final = dir / L"trace.json";
    rename.data.FileNameLength = static_cast<DWORD>(final.native().size() * sizeof(wchar_t));
    std::memcpy(rename.data.FileName, final.native().data(), rename.data.FileNameLength);
    ok = SetFileInformationByHandle(file.get(), FileRenameInfo, &rename, sizeof(rename)) != 0;
  } else ok = false;
  if (!ok) {
    FILE_DISPOSITION_INFO discard{TRUE};
    SetFileInformationByHandle(file.get(), FileDispositionInfo, &discard, sizeof(discard));
  }
  return ok;
}

class WriterTask {
 public:
  struct Control {
    std::mutex mutex;
    std::condition_variable changed;
    bool stopping = false, done = false;
    std::atomic<bool> cancel{false};
    void waitForStop() {
      std::unique_lock lock(mutex);
      changed.wait_for(lock, duration, [this] { return stopping; });
    }
  };
  template<class Work> explicit WriterTask(Work work) : thread_([control = control_, work = std::move(work)] {
    try { work(*control); } catch (...) { /* Incomplete export remains unpublished. */ }
    { std::lock_guard lock(control->mutex); control->done = true; }
    control->changed.notify_all();
  }) {}
  ~WriterTask() {
    std::unique_lock lock(control_->mutex);
    control_->stopping = true;
    control_->changed.notify_all();
    const bool done = control_->changed.wait_for(lock, std::chrono::milliseconds(350), [this] { return control_->done; });
    if (!done) control_->cancel = true;
    lock.unlock();
    // The writer owns its inputs; a filesystem/driver stall must not keep the host or singleton alive.
    if (done) thread_.join();
    else thread_.detach();
  }
 private:
  std::shared_ptr<Control> control_ = std::make_shared<Control>();
  std::thread thread_;
};

class Trace {
 public:
  Trace(std::filesystem::path root, std::wstring ticket, double (*clock)(), double start) : start_(start),
    worker_([buffer = buffer_, root = std::move(root), ticket = std::move(ticket), clock, start](WriterTask::Control& control) {
      control.waitForStop();
      const auto records = buffer->finish();
      const double end = clock();
      if (control.cancel) return;
      std::ostringstream out;
      out.imbue(std::locale::classic());
      out << std::setprecision(17) << "{\"version\":1,\"drawToPaint\":false,\"startQpcMs\":" << start << ",\"endQpcMs\":" << end << ",\"drops\":[";
      for (uint32_t i = 1; i < limit; ++i) out << (i == 1 ? "" : ",") << buffer->drops(static_cast<Kind>(i));
      out << "],\"pageTailUnknown\":" << (buffer->pageTailUnknown() ? "true" : "false") << ",\"events\":[\n";
      bool first = true;
      for (const Event& e : records) {
        if (control.cancel) return;
        out << (first ? "" : ",\n");
        writeEvent(out, e);
        first = false;
      }
      out << "\n]}\n";
      if (out) publishFile(root, ticket, out.view(), control.cancel);
    }) {}
  double deadline() const { return start_ + std::chrono::duration<double, std::milli>(duration).count(); }
  Buffer& buffer() const { return *buffer_; }
  bool active() const { return buffer_->active(); }
  void put(Event event) { buffer_->put(event); }
  void drop(Kind kind) { buffer_->drop(kind); }
 private:
  double start_;
  std::shared_ptr<Buffer> buffer_ = std::make_shared<Buffer>();
  WriterTask worker_;
};
} // namespace handtimeline
