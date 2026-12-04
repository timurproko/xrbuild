#pragma once
#include <stdexcept>
#include "host_channel.h"
#include "page_channel_pipe.h"
inline void pageChannelTests() {
  const auto require = [](bool value) { if (!value) throw std::runtime_error("Native page channel regression"); };
  channel::Server server; require(server.start());
  const uint8_t pose[] = {1, 2, 3}; server.publish(channel::kHands, pose, sizeof(pose));
  auto page = server.openPage(); require(page != nullptr && server.clientCount() == 1);
  auto first = server.pageExchange(page, {}); bool found = false;
  for (const auto& frame : first) if (frame[0] == channel::kHands) { require(frame.size() == sizeof(channel::Header) + sizeof(pose)); found = frame.back() == 3; }
  require(found && server.pageExchange(page, {}).empty());
  std::atomic<bool> listening{true};
  std::atomic<bool> woke{false};
  std::thread waiter([&] { server.waitPage(page, listening); woke = true; });
  Sleep(10); server.publish(channel::kHands, pose, sizeof(pose)); waiter.join(); require(woke);
  require(server.pageExchange(page, {}, false).empty());
  require(!server.pageExchange(page, {}).empty());
  require(server.pageExchange(page, {}, false, true).empty());
  require(!server.pageExchange(page, {}).empty());
  uint8_t newest = 4; server.publish(channel::kHands, &newest, 1); newest = 5; server.publish(channel::kHands, &newest, 1);
  auto next = server.pageExchange(page, {}); require(next.size() == 1 && next[0].back() == 5);
  std::vector<uint8_t> image(3 * 1024 * 1024, 9); server.publish(channel::kDebugImage, image.data(), image.size());
  auto images = server.pageExchange(page, {}); require(images.size() == 1 && images[0].size() == image.size() + sizeof(channel::Header));
  const auto incoming = [](uint8_t type, const std::string& text) {
    channel::Header header{type, channel::kVersion, 0, 1, 0}; std::vector<uint8_t> result(sizeof(header) + text.size());
    memcpy(result.data(), &header, sizeof(header)); memcpy(result.data() + sizeof(header), text.data(), text.size()); return result;
  };
  int controls = 0; server.onMessage = [&](const uint8_t*, size_t) { ++controls; };
  server.pageExchange(page, {incoming(channel::kPageFrame, ""), incoming(104, ""), {1, 2, 3}}); require(controls == 1);
  server.pageExchange(page, {incoming(channel::kDebugControl, "{\"op\":\"watch\",\"topics\":[\"core.frame\"]}")});
  require(server.debugWatched("core.frame"));
  server.closePage(page); require(server.clientCount() == 0 && !server.debugWatched("core.frame"));
  require(server.pageExchange(page, {}).empty()); server.stop();
  const auto name = std::to_string(GetCurrentProcessId()) + "-" + std::to_string(channel::hostTimeMs());
  const auto pid = GetCurrentProcessId();
  auto pipe = meshpage::ChannelPipe::server(name, pid); require(bool(pipe));
  std::atomic<bool> active{true}, result{false};
  std::mutex deadlineMutex; std::condition_variable deadlineCv; bool finished = false;
  std::thread deadline([&] { std::unique_lock lock(deadlineMutex); if (!deadlineCv.wait_for(lock, std::chrono::seconds(3), [&] { return finished; })) active = false; });
  const std::vector<char> packet(3 * 1024 * 1024, 7);
  std::thread writer([&] { result = pipe->accept(active) && pipe->write(packet, active) && pipe->acknowledged(active); });
  auto client = meshpage::ChannelPipe::client(name, pid, active); std::vector<char> delivered;
  const bool received = client && client->read(delivered, active) && delivered == packet && client->acknowledge(active);
  if (!received) active = false;
  writer.join(); { std::lock_guard lock(deadlineMutex); finished = true; deadlineCv.notify_all(); } deadline.join();
  require(received && result);
  auto wrongServer = meshpage::ChannelPipe::server(name + "-server", pid); require(bool(wrongServer));
  require(!meshpage::ChannelPipe::client(name + "-server", pid + 1, active));
  auto wrongClient = meshpage::ChannelPipe::server(name + "-client", pid + 1); require(bool(wrongClient));
  auto other = meshpage::ChannelPipe::client(name + "-client", pid, active); require(bool(other));
  require(!wrongClient->accept(active)); wrongClient->disconnect();
  auto cancelled = meshpage::ChannelPipe::server(name + "-cancel", pid); require(bool(cancelled));
  result = true;
  std::thread connecting([&] { result = cancelled->accept(active); });
  Sleep(10); const auto began = channel::hostTimeMs(); active = false; connecting.join();
  require(!result && channel::hostTimeMs() - began < 1000);
}
