#include "host_channel.h"

#include <ws2tcpip.h>
#include <windows.h>
#include <bcrypt.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>

#include "json_util.h"
#include "log.h"

namespace channel {

double hostTimeMs() {
  static LARGE_INTEGER freq = [] {
    LARGE_INTEGER f;
    QueryPerformanceFrequency(&f);
    return f;
  }();
  LARGE_INTEGER now;
  QueryPerformanceCounter(&now);
  return double(now.QuadPart) * 1000.0 / double(freq.QuadPart);
}

std::vector<uint8_t> encodeHands(const XrbHandFrame& frame) {
  const uint32_t count = frame.count > 255 ? 255 : frame.count;
  std::vector<uint8_t> out(16 + count * sizeof(XrbHand));
  const float hz = frame.tracking_hz;
  memcpy(&out[0], &frame.capture_time_ms, 8);
  memcpy(&out[8], &hz, 4);
  out[12] = (uint8_t)count;
  out[13] = (uint8_t)(frame.capabilities & 0xFF);
  if (count && frame.hands) memcpy(&out[16], frame.hands, count * sizeof(XrbHand));
  return out;
}

std::vector<uint8_t> encodeStatus(int state, float trackingHz, const std::string& text) {
  const uint16_t len = (uint16_t)(std::min)(text.size(), (size_t)0xFFFF);
  std::vector<uint8_t> p(10 + len);
  p[0] = (uint8_t)state;
  memcpy(&p[4], &trackingHz, 4);
  memcpy(&p[8], &len, 2);
  memcpy(&p[10], text.data(), len);
  return p;
}

bool encodeImage(const XrbImage& image, std::vector<uint8_t>* payload, MessageType* type) {
  if (image.stream >= (uint32_t)kDebugStreams || image.width <= 0 || image.height <= 0 || !image.pixels) return false;
  if (image.format != XRB_IMAGE_Y8 && image.format != XRB_IMAGE_RGB8) return false;
  const int bpp = image.format == XRB_IMAGE_RGB8 ? 3 : 1;
  const uint32_t boxes = image.box_count > 255 ? 255 : image.box_count;
  const size_t labelLen = image.label ? (std::min)(strlen(image.label), (size_t)255) : 0;
  const size_t row = (size_t)image.width * bpp;
  payload->assign(12 + labelLen + boxes * 20 + row * image.height, 0);
  uint8_t* p = payload->data();
  p[0] = (uint8_t)image.stream;
  p[1] = (uint8_t)image.format;
  p[2] = (uint8_t)boxes;
  p[3] = (uint8_t)labelLen;
  const uint16_t dims[4] = {(uint16_t)image.width, (uint16_t)image.height,
                            (uint16_t)(image.full_width > 0 ? image.full_width : image.width),
                            (uint16_t)(image.full_height > 0 ? image.full_height : image.height)};
  memcpy(p + 4, dims, sizeof(dims));
  size_t o = 12;
  if (labelLen) memcpy(p + o, image.label, labelLen);
  o += labelLen;
  for (uint32_t i = 0; i < boxes; i++, o += 20) memcpy(p + o, &image.boxes[i], 20);
  const size_t stride = image.stride > 0 ? (size_t)image.stride : row;
  for (int y = 0; y < image.height; y++) memcpy(p + o + y * row, image.pixels + y * stride, row);
  *type = (MessageType)(kDebugImage + image.stream);
  return true;
}

static std::string base64(const uint8_t* d, size_t n) {
  static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string o;
  for (size_t i = 0; i < n; i += 3) {
    uint32_t v = d[i] << 16 | (i + 1 < n ? d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0);
    o += t[v >> 18 & 63];
    o += t[v >> 12 & 63];
    o += i + 1 < n ? t[v >> 6 & 63] : '=';
    o += i + 2 < n ? t[v & 63] : '=';
  }
  return o;
}

std::string acceptKey(const std::string& key) {
  std::string in = key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
  uint8_t digest[20]{};
  BCRYPT_ALG_HANDLE alg = nullptr;
  BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA1_ALGORITHM, nullptr, 0);
  BCryptHash(alg, nullptr, 0, (PUCHAR)in.data(), (ULONG)in.size(), digest, sizeof(digest));
  BCryptCloseAlgorithmProvider(alg, 0);
  return base64(digest, sizeof(digest));
}

std::vector<uint8_t> encodeBinaryFrame(const uint8_t* data, size_t size) {
  std::vector<uint8_t> f;
  f.reserve(size + 10);
  f.push_back(0x82);  // FIN + binary
  if (size < 126) {
    f.push_back((uint8_t)size);
  } else if (size <= 0xFFFF) {
    f.push_back(126);
    f.push_back((uint8_t)(size >> 8));
    f.push_back((uint8_t)size);
  } else {
    f.push_back(127);
    for (int i = 7; i >= 0; i--) f.push_back((uint8_t)((uint64_t)size >> (i * 8)));
  }
  f.insert(f.end(), data, data + size);
  return f;
}

struct Server::Client {
  SOCKET sock = INVALID_SOCKET;
  std::mutex m;
  std::condition_variable cv;
  std::map<uint8_t, std::vector<uint8_t>> pending;  // newest frame per message type
  // kDebug frames, newest per key: "0d <topic>" declaration, "1v <topic>" data, "2w" watched
  // (the key order is the send order: a declaration goes before its data).
  std::map<std::string, std::vector<uint8_t>> debugPending;
  uint64_t id = 0;
  bool closed = false, authenticated = false;
  uint32_t pendingSequence = 0, waitingSequence = 0;
  std::thread writer, reader;
};

static std::string randomToken() {
  uint8_t b[16];
  BCryptGenRandom(nullptr, b, sizeof(b), BCRYPT_USE_SYSTEM_PREFERRED_RNG);
  std::string s;
  char hex[3];
  for (uint8_t x : b) sprintf_s(hex, "%02x", x), s += hex;
  return s;
}

Server::~Server() { stop(); }
namespace { thread_local std::weak_ptr<void> tSender; }
std::weak_ptr<void> Server::sender() const { return tSender; }
bool Server::sendTo(const std::weak_ptr<void>& to, MessageType type, const void* payload, size_t size) {
  const auto c = std::static_pointer_cast<Client>(to.lock()); if (!c || !sessionToken.empty()) return false;
  std::vector<uint8_t> msg(sizeof(Header) + size); Header h{type, kVersion, 0, ++seq_, hostTimeMs()};
  memcpy(msg.data(), &h, sizeof(h)); if (size) memcpy(msg.data() + sizeof(h), payload, size);
  auto frame = encodeBinaryFrame(msg.data(), msg.size());
  std::lock_guard<std::mutex> g(clientsMutex_); if (std::find(clients_.begin(), clients_.end(), c) == clients_.end()) return false;
  std::lock_guard<std::mutex> cg(c->m); if (c->closed) return false;
  c->pending[static_cast<uint8_t>(type)] = std::move(frame); c->cv.notify_one(); return true;
}

std::shared_ptr<Server::Client> Server::openPage() {
  if (!running_ || !sessionToken.empty()) return {};
  auto c = std::make_shared<Client>();
  std::lock_guard lock(clientsMutex_); c->id = ++nextClientId_; c->authenticated = true;
  c->pending = lastFrames_;
  for (const auto& [topic, text] : debug_.declarations()) c->debugPending["0d " + topic] = frame(kDebug, text.data(), text.size());
  if (!debugWatchedFrame_.empty()) c->debugPending["2w"] = debugWatchedFrame_;
  clients_.push_back(c); ++clientCount_; return c;
}
void Server::closePage(const std::shared_ptr<Client>& c) {
  if (!c) return;
  bool changed = false;
  { std::lock_guard lock(clientsMutex_);
    const auto at = std::find(clients_.begin(), clients_.end(), c); if (at == clients_.end()) return;
    { std::lock_guard clientLock(c->m); if (!c->closed) { c->closed = true; --clientCount_; } }
    changed = debug_.removeClient(c->id); clients_.erase(at);
    if (changed) broadcastWatchedLocked();
  }
  c->cv.notify_all();
  if (changed) notifyDebugWatch();
}
void Server::waitPage(const std::shared_ptr<Client>& c, const std::atomic<bool>& active) {
  if (!c) return;
  std::unique_lock lock(c->m);
  c->cv.wait_for(lock, std::chrono::milliseconds(100), [&] { return !active || c->closed || !c->pending.empty() || !c->debugPending.empty(); });
}
std::vector<std::vector<uint8_t>> Server::pageExchange(const std::shared_ptr<Client>& c, const std::vector<std::vector<uint8_t>>& incoming, bool drain, bool seed) {
  if (!c || !running_ || incoming.size() > 8) return {};
  { std::lock_guard lock(clientsMutex_); if (std::find(clients_.begin(), clients_.end(), c) == clients_.end()) return {};
    if (seed) { std::lock_guard clientLock(c->m); for (const auto& [type, bytes] : lastFrames_) c->pending[type] = bytes; c->cv.notify_all(); }
  }
  for (const auto& bytes : incoming) {
    if (bytes.size() < sizeof(Header) || bytes.size() > kDebugMaxPayload + sizeof(Header) || bytes[1] != kVersion || bytes[2] || bytes[3]) continue;
    const auto type = bytes[0];
    if (type == kDebugControl) {
      const std::string text(bytes.begin() + sizeof(Header), bytes.end()); bool changed = false;
      acceptDebug(c, text, &changed);
      if (changed) notifyDebugWatch();
    } else if (type == kPageFrame || type == kSetView || type == kSetProjection || type == kSetPause || type == 105) {
      if (onMessage) onMessage(bytes.data(), bytes.size());
    }
  }
  if (!drain) return {};
  // Reuse the normal client's newest-per-type queues, including debug watches.
  // One bounded batch; excess newest entries remain queued for the next poll.
  std::vector<std::vector<uint8_t>> output; size_t total = 0;
  std::lock_guard lock(c->m); if (c->closed) return {};
  const auto collect = [&](auto& pending) {
    for (auto it = pending.begin(); it != pending.end();) {
      if (output.size() >= 128 || total + it->second.size() + 4 > kPageBatchBytes - 4) { ++it; continue; }
      const auto& wire = it->second; const size_t header = (wire[1] & 127) < 126 ? 2 : (wire[1] & 127) == 126 ? 4 : 10;
      total += wire.size() + 4; output.emplace_back(wire.begin() + header, wire.end()); it = pending.erase(it);
    }
  };
  collect(c->pending); collect(c->debugPending); return output;
}

bool Server::start() {
  WSADATA wsa;
  if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) return false;
  listen_ = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (listen_ == INVALID_SOCKET) return false;
  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);  // never reachable from the network
  addr.sin_port = 0;                               // the OS picks a free port
  if (bind(listen_, (sockaddr*)&addr, sizeof(addr)) != 0 || ::listen(listen_, 4) != 0) return false;
  int len = sizeof(addr);
  getsockname(listen_, (sockaddr*)&addr, &len);
  port_ = ntohs(addr.sin_port);
  token_ = randomToken();
  if (sessionToken.empty()) {
    const std::string watched = debug_.watchedJson();  // nobody watches yet; retained for every connection
    std::lock_guard<std::mutex> g(clientsMutex_);
    debugWatchedFrame_ = frame(kDebug, watched.data(), watched.size());
  }
  running_ = true;
  acceptThread_ = std::thread([this] { acceptLoop(); });
  LOGI("[channel] listening on 127.0.0.1:%d", port_);
  return true;
}

std::string Server::url() const { return "ws://127.0.0.1:" + std::to_string(port_) + (sessionToken.empty() ? "/?token=" + token_ : sessionPath); }

void Server::stop() {
  if (!running_.exchange(false)) return;
  closesocket(listen_);
  if (acceptThread_.joinable()) acceptThread_.join();
  std::vector<std::shared_ptr<Client>> cs;
  {
    std::lock_guard<std::mutex> g(clientsMutex_);
    cs.swap(clients_);
  }
  for (auto& c : cs) {
    {
      std::lock_guard<std::mutex> g(c->m);
      c->closed = true;
    }
    c->cv.notify_all();
    shutdown(c->sock, SD_BOTH);
    closesocket(c->sock);
    if (c->writer.joinable()) c->writer.join();
    if (c->reader.joinable()) c->reader.join();
  }
  WSACleanup();
}

void Server::acceptLoop() {
  while (running_) {
    SOCKET s = accept(listen_, nullptr, nullptr);
    if (s == INVALID_SOCKET) continue;  // stop() closes the socket and running_ ends the loop
    if (!sessionToken.empty()) {
      std::lock_guard<std::mutex> lock(clientsMutex_); int alive = 0;
      for (const auto& client : clients_) { std::lock_guard<std::mutex> clientLock(client->m); if (!client->closed) ++alive; }
      if (alive >= 4) { closesocket(s); continue; }
    }
    auto c = std::make_shared<Client>();
    c->sock = s;
    c->reader = std::thread([this, c] { serve(c); });
    std::vector<std::shared_ptr<Client>> gone;
    {
      std::lock_guard<std::mutex> g(clientsMutex_);
      for (auto it = clients_.begin(); it != clients_.end();) {
        bool closed;
        {
          std::lock_guard<std::mutex> cg((*it)->m);
          closed = (*it)->closed;
        }
        if (closed) gone.push_back(*it), it = clients_.erase(it);
        else ++it;
      }
      clients_.push_back(c);
    }
    for (auto& old : gone) {  // a reloaded page leaves its old connection behind
      old->cv.notify_all();
      closesocket(old->sock);
      if (old->writer.joinable()) old->writer.join();
      if (old->reader.joinable()) old->reader.join();
    }
  }
}

static bool recvAll(SOCKET s, uint8_t* buf, size_t n, ULONGLONG deadline = 0) {
  while (n > 0) {
    if (deadline) {
      const auto now = GetTickCount64(); if (now >= deadline) return false;
      const DWORD remaining = static_cast<DWORD>(deadline - now);
      setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&remaining), sizeof(remaining));
    }
    int r = recv(s, (char*)buf, (int)n, 0);
    if (r <= 0) return false;
    buf += r;
    n -= (size_t)r;
  }
  return true;
}

static bool receivePayload(SOCKET socket, size_t maximum, bool strict, uint8_t* opcode, std::vector<uint8_t>* payload, ULONGLONG deadline = 0) {
  uint8_t h[2]; if (!recvAll(socket, h, 2, deadline)) return false;
  if (strict && ((h[0] & 0xF0) != 0x80 || !(h[1] & 0x80))) return false;
  *opcode = h[0] & 15; uint64_t len = h[1] & 127;
  if (len == 126) { uint8_t bytes[2]; if (!recvAll(socket, bytes, 2, deadline)) return false; len = uint64_t(bytes[0]) << 8 | bytes[1]; }
  else if (len == 127) { uint8_t bytes[8]; if (!recvAll(socket, bytes, 8, deadline)) return false; len = 0; for (uint8_t b : bytes) len = len << 8 | b; }
  if (len > maximum) return false;
  uint8_t mask[4]{}; if ((h[1] & 128) && !recvAll(socket, mask, 4, deadline)) return false;
  payload->resize(size_t(len)); if (len && !recvAll(socket, payload->data(), size_t(len), deadline)) return false;
  for (size_t i = 0; i < payload->size(); ++i) (*payload)[i] ^= mask[i & 3];
  return true;
}
static bool sendAll(SOCKET socket, const uint8_t* bytes, size_t size) {
  while (size) { int sent = send(socket, reinterpret_cast<const char*>(bytes), int(size), 0); if (sent <= 0) return false; bytes += sent; size -= sent; }
  return true;
}
void Server::serve(std::shared_ptr<Client> c) {
  // ---- HTTP upgrade handshake
  DWORD timeout = sessionToken.empty() ? 3000 : 2000;
  const auto handshakeDeadline = GetTickCount64() + timeout;
  setsockopt(c->sock, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
  std::string req;
  char buf[2048];
  while (req.find("\r\n\r\n") == std::string::npos && req.size() < 8192) {
    if (!sessionToken.empty()) {
      const auto now = GetTickCount64(); if (now >= handshakeDeadline) break;
      const DWORD remaining = static_cast<DWORD>(handshakeDeadline - now);
      setsockopt(c->sock, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&remaining), sizeof(remaining));
    }
    int r = recv(c->sock, buf, sizeof(buf), 0);
    if (r <= 0) break;
    req.append(buf, r);
  }
  auto header = [&](const char* name) {
    std::string lower = req;
    for (char& ch : lower) ch = (char)tolower(static_cast<unsigned char>(ch));
    std::string key = std::string("\r\n") + name + ":";
    size_t p = lower.find(key);
    if (p == std::string::npos) return std::string();
    size_t start = req.find_first_not_of(' ', p + key.size()), end = req.find("\r\n", start);
    if (start == std::string::npos || end == std::string::npos) return std::string();
    return req.substr(start, end - start);
  };
  std::string wsKey = header("sec-websocket-key");
  const bool session = !sessionToken.empty();
  bool tokenOk = session ? req.starts_with("GET " + sessionPath + " HTTP/1.1\r\n") && header("origin") == sessionOrigin && header("host") == "127.0.0.1:" + std::to_string(port_)
    : req.find("token=" + token_) != std::string::npos;
  if (session) tokenOk = tokenOk && req.find("\r\n\r\n") != std::string::npos && header("sec-websocket-version") == "13" && wsKey.size() == 24;
  if (wsKey.empty() || !tokenOk) {
    const char* resp = "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n";
    send(c->sock, resp, (int)strlen(resp), 0);
    std::string first = req.substr(0, (std::min)(req.size(), (size_t)300));
    for (char& ch : first) if (ch == 13 || ch == 10) ch = 124;  // CR/LF -> |
    char hex[64] = "";
    for (size_t i = 0; i < req.size() && i < 8; i++) sprintf_s(hex + i * 3, 4, "%02x ", (unsigned char)req[i]);
    if (!session) LOGI("[channel] rejected a connection (%s): %zu bytes [%s] %s", wsKey.empty() ? "not a WebSocket upgrade" : "bad token", req.size(), hex, first.c_str());
    { std::lock_guard<std::mutex> lock(c->m); closesocket(c->sock); c->sock = INVALID_SOCKET; c->closed = true; }
    return;
  }
  std::string resp = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
                     acceptKey(wsKey) + "\r\n\r\n";
  send(c->sock, resp.data(), (int)resp.size(), 0);
  if (session) {
    timeout = 2000; setsockopt(c->sock, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&timeout), sizeof(timeout));
    uint8_t opcode = 0; std::vector<uint8_t> auth;
    const auto& expectedAuth = sessionAuthentication.empty() ? sessionToken : sessionAuthentication;
    bool accepted = receivePayload(c->sock, 256, true, &opcode, &auth, GetTickCount64() + 2000) && opcode == 2 && auth.size() == expectedAuth.size();
    unsigned char difference = 0; if (accepted) for (size_t i = 0; i < auth.size(); ++i) difference |= auth[i] ^ expectedAuth[i];
    int expected = 0;
    accepted = accepted && difference == 0 && clientCount_.compare_exchange_strong(expected, 1);
    if (!accepted) { shutdown(c->sock, SD_BOTH); std::lock_guard<std::mutex> lock(c->m); c->closed = true; return; }
    { std::lock_guard<std::mutex> lock(c->m); c->authenticated = true; }
    timeout = 5000; setsockopt(c->sock, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&timeout), sizeof(timeout));
    timeout = 2000; setsockopt(c->sock, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<const char*>(&timeout), sizeof(timeout));
  }
  BOOL noDelay = TRUE;
  setsockopt(c->sock, IPPROTO_TCP, TCP_NODELAY, (const char*)&noDelay, sizeof(noDelay));
  if (!session) { timeout = 0; setsockopt(c->sock, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout)); }
  {
    // A page that connects late (or reloads) still gets the current state, e.g. the
    // tracking status that was sent once at start-up.
    std::lock_guard<std::mutex> g(clientsMutex_);
    std::lock_guard<std::mutex> cg(c->m);
    if (!session) {
      for (const auto& [type, frame] : lastFrames_) c->pending[type] = frame;
      // Debug topics: every declaration and the current watched list; data only once it watches.
      c->id = ++nextClientId_;
      for (const auto& [topic, text] : debug_.declarations()) c->debugPending["0d " + topic] = frame(kDebug, text.data(), text.size());
      if (!debugWatchedFrame_.empty()) c->debugPending["2w"] = debugWatchedFrame_;
    }
  }
  if (!session) clientCount_++;
  LOGI("[channel] page connected (%d client%s)", clientCount_.load(), clientCount_.load() == 1 ? "" : "s");

  // ---- writer: sends the newest pending frame of each type
  c->writer = std::thread([this, c, session] {
    for (;;) {
      std::map<uint8_t, std::vector<uint8_t>> out;
      std::map<std::string, std::vector<uint8_t>> debugOut;
      {
        std::unique_lock<std::mutex> g(c->m);
        const auto ready = [&] {
          if (c->closed || !c->debugPending.empty()) return true;
          for (const auto& entry : c->pending) if (!session || entry.first != sessionFrameType || !c->waitingSequence) return true;
          return false;
        };
        if (orderedNext) c->cv.wait_for(g, std::chrono::milliseconds(5), ready);
        else c->cv.wait(g, ready);
        if (c->closed) return;
        if (orderedNext && !c->waitingSequence) {
          auto message = orderedNext();
          if (message.size() >= sizeof(Header) && message.size() <= 128 * 1024) {
            Header h; memcpy(&h, message.data(), sizeof(h));
            c->waitingSequence = h.seq;
            out.emplace(sessionFrameType, encodeBinaryFrame(message.data(), message.size()));
          }
        }
        for (auto it = c->pending.begin(); it != c->pending.end();) {
          if (session && it->first == sessionFrameType && c->waitingSequence) { ++it; continue; }
          if (session && it->first == sessionFrameType) c->waitingSequence = c->pendingSequence;
          out.emplace(it->first, std::move(it->second)); it = c->pending.erase(it);
        }
        debugOut.swap(c->debugPending);
      }
      auto sendFrame = [&](const std::vector<uint8_t>& frame) {
        if (sendAll(c->sock, frame.data(), frame.size())) return true;
        std::lock_guard<std::mutex> g(c->m);
        c->closed = true; shutdown(c->sock, SD_BOTH);
        return false;
      };
      for (auto& [type, frame] : out) if (!sendFrame(frame)) return;
      for (auto& [key, frame] : debugOut) if (!sendFrame(frame)) return;
    }
  });

  // ---- reader: client frames are masked; handle binary, ping and close
  for (;;) {
    uint8_t opcode = 0; std::vector<uint8_t> payload;
    if (!receivePayload(c->sock, session ? sessionIncomingMaxBytes : 1 << 20, session, &opcode, &payload, session ? GetTickCount64() + 5000 : 0)) break;
    if (session && (opcode != 2 && opcode != 8 && opcode != 9 || (opcode == 8 || opcode == 9) && payload.size() > 125)) break;
    if (session && opcode == 2 && payload.size() == 5 && payload[0] == 110) {
      uint32_t sequence = 0; memcpy(&sequence, payload.data() + 1, 4);
      std::lock_guard<std::mutex> lock(c->m);
      if (sequence == c->waitingSequence) { c->waitingSequence = 0; c->cv.notify_one(); }
      continue;
    }
    if (opcode == 0x8) break;  // close
    if (opcode == 0x9) {       // ping -> pong
      std::vector<uint8_t> pong = encodeBinaryFrame(payload.data(), payload.size());
      pong[0] = 0x8A;
      std::lock_guard<std::mutex> g(c->m);
      c->pending[0xFF] = std::move(pong);
      c->cv.notify_one();
    } else if (opcode == 0x2 && !session && payload.size() >= sizeof(Header) && payload[0] == kDebugControl) {
      // Debug topics are routed here: watch lists belong to the connection that sent them.
      bool watchChanged = false;
      acceptDebug(c, std::string(payload.begin() + sizeof(Header), payload.end()), &watchChanged);
      if (watchChanged) notifyDebugWatch();
    } else if (opcode == 0x2 && onMessage) {
      tSender = c; onMessage(payload.data(), payload.size()); tSender.reset();
    }
  }
  {
    std::lock_guard<std::mutex> g(c->m);
    c->closed = true;
  }
  c->cv.notify_all();
  clientCount_--;
  LOGI("[channel] page disconnected");
  if (!session) {  // a client that disconnects watches nothing
    bool watchChanged = false;
    {
      std::lock_guard<std::mutex> g(clientsMutex_);
      watchChanged = debug_.removeClient(c->id);
      if (watchChanged) broadcastWatchedLocked();
    }
    if (watchChanged) notifyDebugWatch();
  }
  if (session && onDisconnect) onDisconnect();
}

std::vector<uint8_t> Server::frame(MessageType type, const void* payload, size_t size) {
  std::vector<uint8_t> msg(sizeof(Header) + size);
  Header h{type, kVersion, 0, ++seq_, hostTimeMs()};
  memcpy(msg.data(), &h, sizeof(h));
  if (size) memcpy(msg.data() + sizeof(h), payload, size);
  return encodeBinaryFrame(msg.data(), msg.size());
}

// A topic for the log: bounded and printable (it may come from a client).
static std::string printable(const std::string& s) {
  std::string o = s.substr(0, 64);
  for (char& ch : o) if ((unsigned char)ch < 0x20 || (unsigned char)ch >= 0x7F) ch = '?';
  return o + (s.size() > 64 ? "..." : "");
}

DebugResult Server::acceptDebug(const std::shared_ptr<Client>& from, const std::string& text, bool* watchChanged) {
  *watchChanged = false;
  std::lock_guard<std::mutex> g(clientsMutex_);
  DebugResult r = debug_.accept(text, from != nullptr);
  switch (r.kind) {
    case DebugResult::kRejected:
      if (r.logRejection)
        LOGI("[channel] debug message from %s rejected (%s): topic '%s'", from ? "a client" : "the host", r.reason.c_str(),
             printable(r.topic).c_str());
      break;
    case DebugResult::kDeclared: {  // every client, now and later (declarations are replayed)
      const std::vector<uint8_t> f = frame(kDebug, text.data(), text.size());
      for (auto& c : clients_) {
        std::lock_guard<std::mutex> cg(c->m);
        if (c->closed) continue;
        c->debugPending["0d " + r.topic] = f;
        c->cv.notify_one();
      }
      break;
    }
    case DebugResult::kData: {  // only the watchers; each keeps the newest unsent value per topic
      std::vector<uint8_t> f;
      for (auto& c : clients_) {
        if (!debug_.clientWatches(c->id, r.topic)) continue;
        if (f.empty()) f = frame(kDebug, text.data(), text.size());
        std::lock_guard<std::mutex> cg(c->m);
        if (c->closed) continue;
        c->debugPending["1v " + r.topic] = f;
        c->cv.notify_one();
      }
      break;
    }
    case DebugResult::kWatch: {
      std::vector<std::string> added;
      *watchChanged = debug_.setWatch(from->id, r.topics, &added);
      {  // a topic it starts watching: its newest data at once
        std::lock_guard<std::mutex> cg(from->m);
        for (const std::string& topic : added)
          if (const std::string* data = debug_.latestData(topic)) from->debugPending["1v " + topic] = frame(kDebug, data->data(), data->size());
        if (!added.empty()) from->cv.notify_one();
      }
      if (*watchChanged) broadcastWatchedLocked();
      break;
    }
  }
  return r;
}

void Server::broadcastWatchedLocked() {
  const std::string watched = debug_.watchedJson();
  debugWatchedFrame_ = frame(kDebug, watched.data(), watched.size());
  for (auto& c : clients_) {
    std::lock_guard<std::mutex> cg(c->m);
    if (c->closed) continue;
    c->debugPending["2w"] = debugWatchedFrame_;
    c->cv.notify_one();
  }
}

void Server::notifyDebugWatch() {
  std::lock_guard<std::mutex> n(debugWatchMutex_);
  std::vector<std::string> topics;
  {
    std::lock_guard<std::mutex> g(clientsMutex_);
    topics = debug_.watchedTopics();
  }
  if (onDebugWatch) onDebugWatch(topics);
}

bool Server::publishDebug(const std::string& text) {
  if (!sessionToken.empty()) return false;
  bool watchChanged = false;
  const DebugResult r = acceptDebug(nullptr, text, &watchChanged);
  return r.kind == DebugResult::kDeclared || r.kind == DebugResult::kData;
}

bool Server::debugWatched(const std::string& topic) const {
  std::lock_guard<std::mutex> g(clientsMutex_);
  return debug_.watched(topic);
}

std::vector<uint8_t> Server::publish(MessageType type, const void* payload, size_t size) {
  // Filtered session observations share the SAME newest slot and consumption credit as intact frames.
  const uint8_t slot = !sessionToken.empty() && sessionFrameType == 21 && type == 23 ? sessionFrameType : static_cast<uint8_t>(type);
  if (!sessionToken.empty() && (size > 128 * 1024 - sizeof(Header) || slot != sessionFrameType && size > 16384)) return {};
  const uint32_t sequence = ++seq_;
  if (!sessionToken.empty() && !sequence) { if (onDisconnect) onDisconnect(); return {}; }
  std::vector<uint8_t> msg(sizeof(Header) + size);
  Header h{type, kVersion, 0, sequence, hostTimeMs()};
  memcpy(msg.data(), &h, sizeof(h));
  if (size) memcpy(msg.data() + sizeof(h), payload, size);
  std::vector<uint8_t> frame = encodeBinaryFrame(msg.data(), msg.size());
  std::lock_guard<std::mutex> g(clientsMutex_);
  lastFrames_[slot] = frame;
  for (auto& c : clients_) {
    std::lock_guard<std::mutex> cg(c->m);
    if (c->closed || !sessionToken.empty() && !c->authenticated) continue;
    if (!sessionToken.empty() && slot == sessionFrameType) c->pendingSequence = h.seq;
    c->pending[slot] = frame;  // replaces any older unsent message of this type
    c->cv.notify_one();
  }
  return msg;
}

// ---- debug topics: validation, retention and watch lists (no sockets, no locks)

// Characters, not bytes: UTF-8 continuation bytes do not count.
static size_t utf8Chars(const std::string& s) {
  size_t n = 0;
  for (unsigned char c : s) n += (c & 0xC0) != 0x80;
  return n;
}

bool validDebugTopic(const std::string& topic) {
  if (topic.size() > kDebugMaxTopicName) return false;
  size_t start;
  if (topic.rfind("core.", 0) == 0) start = 5;
  else if (topic.rfind("app.", 0) == 0) start = 4;
  else if (topic.rfind("plugin.", 0) == 0 && topic.find('.', 7) != std::string::npos) start = 7;
  else return false;
  // One or more segments separated by '.', each [a-z0-9][a-z0-9_-]*.
  bool segmentStart = true;
  for (size_t i = start; i < topic.size(); i++) {
    const char c = topic[i];
    if (c == '.') {
      if (segmentStart) return false;
      segmentStart = true;
      continue;
    }
    const bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || (!segmentStart && (c == '_' || c == '-'));
    if (!ok) return false;
    segmentStart = false;
  }
  return !segmentStart;
}

static bool validFieldKey(const std::string& key) {
  if (key.empty() || key.size() > 40) return false;
  auto alpha = [](char c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); };
  if (!alpha(key[0])) return false;
  for (size_t i = 1; i < key.size(); i++)
    if (!alpha(key[i]) && !(key[i] >= '0' && key[i] <= '9') && key[i] != '_') return false;
  return true;
}

static bool stringOfLength(const nlohmann::json& j, const char* key, size_t minChars, size_t maxChars, bool required) {
  auto it = j.find(key);
  if (it == j.end()) return !required;
  if (!it->is_string()) return false;
  const size_t n = utf8Chars(it->get_ref<const std::string&>());
  return n >= minChars && n <= maxChars;
}

static bool optionalNumber(const nlohmann::json& j, const char* key) {
  auto it = j.find(key);
  if (it == j.end()) return true;
  return it->is_number() && std::isfinite(it->get<double>());
}

static bool validDeclaration(const nlohmann::json& j) {
  if (!stringOfLength(j, "title", 1, 80, true) || !stringOfLength(j, "group", 1, 40, true)) return false;
  auto fields = j.find("fields");
  if (fields == j.end() || !fields->is_array() || fields->size() > 32) return false;
  for (const nlohmann::json& f : *fields) {
    if (!f.is_object()) return false;
    auto key = f.find("key");
    if (key == f.end() || !key->is_string() || !validFieldKey(key->get_ref<const std::string&>())) return false;
    if (!stringOfLength(f, "label", 0, SIZE_MAX, false) || !stringOfLength(f, "unit", 0, SIZE_MAX, false)) return false;
    if (!optionalNumber(f, "good") || !optionalNumber(f, "warn") || !optionalNumber(f, "max")) return false;
  }
  return true;
}

static bool validData(const nlohmann::json& j) {
  auto t = j.find("t");
  if (t == j.end() || !t->is_number() || !std::isfinite(t->get<double>())) return false;
  auto values = j.find("values");
  if (values == j.end() || !values->is_object()) return false;
  for (auto it = values->begin(); it != values->end(); ++it) {
    const nlohmann::json& v = it.value();
    if (v.is_null()) continue;
    if (v.is_number()) {
      if (!std::isfinite(v.get<double>())) return false;
      continue;
    }
    if (v.is_string() && utf8Chars(v.get_ref<const std::string&>()) <= 200) continue;
    return false;
  }
  return true;
}

DebugResult DebugTopics::reject(const std::string& topic, const std::string& reason) {
  DebugResult r;
  r.kind = DebugResult::kRejected;
  r.topic = topic;
  r.reason = reason;
  // Bounded: a client sending endless distinct names must not grow the host's memory.
  if (logged_.size() < 512) r.logRejection = logged_.insert(reason + " " + topic).second;
  return r;
}

DebugResult DebugTopics::accept(const std::string& text, bool allowWatch) {
  const nlohmann::json j = nlohmann::json::parse(text, nullptr, false);
  const bool object = !j.is_discarded() && j.is_object();
  // The topic is read first so that every rejection is logged once per topic and reason.
  const std::string topic = object ? jsonOr(j, "topic", "") : std::string();
  if (text.size() > kDebugMaxPayload) return reject(topic, "too-large");
  if (!object) return reject("", "malformed");
  const std::string op = jsonOr(j, "op", "");
  if (op == "watch" && allowWatch) {
    auto list = j.find("topics");
    if (list == j.end() || !list->is_array()) return reject("", "malformed");
    DebugResult r;
    r.kind = DebugResult::kWatch;
    std::set<std::string> names;
    for (const nlohmann::json& name : *list) {
      if (names.size() >= kDebugMaxWatch) break;
      if (name.is_string() && validDebugTopic(name.get_ref<const std::string&>())) names.insert(name.get<std::string>());
    }
    r.topics.assign(names.begin(), names.end());
    return r;
  }
  if (op != "declare" && op != "data") return reject(topic, "bad-op");
  if (allowWatch && topic.rfind("plugin.", 0) == 0) return reject(topic, "namespace");
  if (!validDebugTopic(topic)) {
    const bool namespaced = topic.rfind("core.", 0) == 0 || topic.rfind("app.", 0) == 0;
    return reject(topic, namespaced ? "bad-topic" : "namespace");
  }
  DebugResult r;
  r.topic = topic;
  if (op == "declare") {
    const std::string kind = jsonOr(j, "kind", "");
    if (kind != "metrics" && kind != "record" && kind != "images") return reject(topic, "bad-kind");
    if (!validDeclaration(j)) return reject(topic, "bad-declaration");
    if (!declarations_.count(topic)) {
      size_t reservedMissing = 0;
      bool reserved = false;
      for (const char* name : kDebugReservedCoreTopics) {
        if (!declarations_.count(name)) ++reservedMissing;
        if (topic == name) reserved = true;
      }
      if (declarations_.size() >= kDebugMaxTopics || (!reserved && declarations_.size() + reservedMissing >= kDebugMaxTopics))
        return reject(topic, "too-many-topics");
    }
    declarations_[topic] = text;
    r.kind = DebugResult::kDeclared;
    return r;
  }
  if (!declarations_.count(topic)) return reject(topic, "undeclared");
  if (!validData(j)) return reject(topic, "bad-data");
  data_[topic] = text;
  r.kind = DebugResult::kData;
  return r;
}

bool DebugTopics::setWatch(uint64_t client, const std::vector<std::string>& topics, std::vector<std::string>* added) {
  const std::vector<std::string> before = watchedTopics();
  std::set<std::string> next;
  for (const std::string& t : topics)
    if (next.size() < kDebugMaxWatch && validDebugTopic(t)) next.insert(t);
  const auto old = watches_.find(client);
  if (added) {
    added->clear();
    for (const std::string& t : next)
      if (old == watches_.end() || !old->second.count(t)) added->push_back(t);
  }
  if (next.empty()) watches_.erase(client);
  else watches_[client] = std::move(next);
  return watchedTopics() != before;
}

bool DebugTopics::removeClient(uint64_t client) { return setWatch(client, {}); }

bool DebugTopics::watched(const std::string& topic) const {
  for (const auto& [client, topics] : watches_)
    if (topics.count(topic)) return true;
  return false;
}

bool DebugTopics::clientWatches(uint64_t client, const std::string& topic) const {
  const auto it = watches_.find(client);
  return it != watches_.end() && it->second.count(topic) > 0;
}

std::vector<std::string> DebugTopics::watchedTopics() const {
  std::set<std::string> all;
  for (const auto& [client, topics] : watches_) all.insert(topics.begin(), topics.end());
  return {all.begin(), all.end()};
}

std::string DebugTopics::watchedJson() const {
  return nlohmann::json{{"op", "watched"}, {"topics", watchedTopics()}}.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace);
}

std::vector<std::pair<std::string, std::string>> DebugTopics::declarations() const {
  return {declarations_.begin(), declarations_.end()};
}

const std::string* DebugTopics::latestData(const std::string& topic) const {
  const auto it = data_.find(topic);
  return it == data_.end() ? nullptr : &it->second;
}

}  // namespace channel
