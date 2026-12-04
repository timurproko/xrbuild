#pragma once
#include <windows.h>
#include <sddl.h>
#include <atomic>
#include <memory>
#include <string>
#include <vector>

namespace meshpage {
// Private native data plane, not a browser network endpoint. The unguessable
// name stays in native IPC; both ends verify the other process, and the pipe
// rejects remote clients and grants access only to the current user/System.
class ChannelPipe {
 public:
  ~ChannelPipe() { if (handle_ != INVALID_HANDLE_VALUE) CloseHandle(handle_); }
  static std::shared_ptr<ChannelPipe> server(const std::string& capability, DWORD renderer) {
    HANDLE token = nullptr;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token)) return {};
    DWORD size = 0; GetTokenInformation(token, TokenUser, nullptr, 0, &size);
    std::vector<char> bytes(size);
    const bool got = size && GetTokenInformation(token, TokenUser, bytes.data(), size, &size); CloseHandle(token);
    LPWSTR sid = nullptr;
    if (!got || !ConvertSidToStringSidW(reinterpret_cast<TOKEN_USER*>(bytes.data())->User.Sid, &sid)) return {};
    const auto acl = L"D:P(A;;GA;;;SY)(A;;GA;;;" + std::wstring(sid) + L")"; LocalFree(sid);
    PSECURITY_DESCRIPTOR descriptor = nullptr;
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(acl.c_str(), SDDL_REVISION_1, &descriptor, nullptr)) return {};
    SECURITY_ATTRIBUTES security{sizeof(SECURITY_ATTRIBUTES), descriptor, FALSE};
    const HANDLE handle = CreateNamedPipeW(name(capability).c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
      PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 65536, 4096, 0, &security);
    LocalFree(descriptor);
    return handle == INVALID_HANDLE_VALUE ? nullptr : std::shared_ptr<ChannelPipe>(new ChannelPipe(handle, renderer));
  }
  static std::shared_ptr<ChannelPipe> client(const std::string& capability, DWORD browser, const std::atomic<bool>& active) {
    while (active) {
      const auto path = name(capability);
      const auto handle = CreateFileW(path.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, FILE_FLAG_OVERLAPPED, nullptr);
      if (handle != INVALID_HANDLE_VALUE) {
        ULONG pid = 0;
        if (GetNamedPipeServerProcessId(handle, &pid) && pid == browser) return std::shared_ptr<ChannelPipe>(new ChannelPipe(handle, browser));
        CloseHandle(handle); return {};
      }
      if (GetLastError() != ERROR_PIPE_BUSY) return {};
      WaitNamedPipeW(path.c_str(), 50);
    }
    return {};
  }
  bool accept(const std::atomic<bool>& active) {
    if (connected_) return true;
    OVERLAPPED operation{}; operation.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!operation.hEvent) return false;
    const bool immediate = ConnectNamedPipe(handle_, &operation);
    const DWORD error = immediate ? ERROR_SUCCESS : GetLastError();
    DWORD transferred = 0;
    const bool ok = immediate || error == ERROR_PIPE_CONNECTED || error == ERROR_IO_PENDING && complete(operation, active, transferred);
    CloseHandle(operation.hEvent);
    ULONG pid = 0;
    connected_ = ok && active && GetNamedPipeClientProcessId(handle_, &pid) && pid == peer_;
    return connected_;
  }
  void disconnect() { CancelIoEx(handle_, nullptr); DisconnectNamedPipe(handle_); }
  bool write(const std::vector<char>& bytes, const std::atomic<bool>& active) {
    uint32_t size = uint32_t(bytes.size());
    return transfer(true, &size, sizeof(size), active) && transfer(true, const_cast<char*>(bytes.data()), size, active);
  }
  bool read(std::vector<char>& bytes, const std::atomic<bool>& active) {
    uint32_t size = 0;
    if (!transfer(false, &size, sizeof(size), active) || size < 4 || size > 16 * 1024 * 1024) return false;
    bytes.resize(size); return transfer(false, bytes.data(), size, active);
  }
  bool acknowledge(const std::atomic<bool>& active) { char value = 1; return transfer(true, &value, 1, active); }
  bool acknowledged(const std::atomic<bool>& active) { char value = 0; return transfer(false, &value, 1, active) && value == 1; }
 private:
  ChannelPipe(HANDLE handle, DWORD peer) : handle_(handle), peer_(peer) {}
  static std::wstring name(const std::string& capability) { return L"\\\\.\\pipe\\app-page-channel-" + std::wstring(capability.begin(), capability.end()); }
  bool complete(OVERLAPPED& operation, const std::atomic<bool>& active, DWORD& transferred) {
    while (active) {
      const auto waited = WaitForSingleObject(operation.hEvent, 50);
      if (waited == WAIT_OBJECT_0) return GetOverlappedResult(handle_, &operation, &transferred, FALSE) != FALSE;
      if (waited != WAIT_TIMEOUT) break;
    }
    CancelIoEx(handle_, &operation);
    // The operation owns stack memory, so cancellation must finish before return.
    GetOverlappedResult(handle_, &operation, &transferred, TRUE); return false;
  }
  bool transfer(bool writing, void* data, DWORD size, const std::atomic<bool>& active) {
    OVERLAPPED operation{}; operation.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!operation.hEvent) return false;
    DWORD offset = 0;
    while (active && offset < size) {
      ResetEvent(operation.hEvent); DWORD count = 0;
      const bool immediate = writing ? WriteFile(handle_, static_cast<char*>(data) + offset, size - offset, &count, &operation)
        : ReadFile(handle_, static_cast<char*>(data) + offset, size - offset, &count, &operation);
      if (!immediate && (GetLastError() != ERROR_IO_PENDING || !complete(operation, active, count)) || !count) break;
      offset += count;
    }
    CloseHandle(operation.hEvent); return offset == size;
  }
  HANDLE handle_;
  DWORD peer_;
  bool connected_ = false;
};
}  // namespace meshpage
