#include "debug_topics.h"
#include "machine_topics.h"
#include "host_channel.h"
#include "providers.h"
#include "json_util.h"
#include <iostream>
#include <thread>
#include <stdexcept>
#include <fstream>
#define CHECK(x) do { if (!(x)) throw std::runtime_error(#x); } while (0)
static void testCoreCapacity() {
  using nlohmann::json;
  const std::vector<std::string> core{
    debugtopics::sessionDeclaration(), debugtopics::camerasDeclaration(),
    json{{"op", "declare"}, {"topic", "core.frame"}, {"title", "Frame"}, {"group", "Performance"}, {"kind", "metrics"}, {"fields", json::array()}}.dump(),
    machine::machineDeclaration(), machine::systemDeclaration(),
    json{{"op", "declare"}, {"topic", "core.renderer"}, {"title", "Renderer"}, {"group", "Performance"}, {"kind", "metrics"}, {"fields", json::array()}}.dump()};
  CHECK(core.size() == sizeof(channel::kDebugReservedCoreTopics) / sizeof(channel::kDebugReservedCoreTopics[0]));
  auto declarations = json::array();
  for (int i = 0; i < 64; ++i) declarations.push_back(json{{"topic", "t" + std::to_string(i)}, {"title", "Topic"}, {"group", "Input"}, {"kind", "metrics"}, {"fields", json::array()}});
  // All 64 core-before/after permutations, with one or two plugin manifests (128 cases).
  // Both SDK Frame and Renderer may arrive after every native plugin has registered.
  const unsigned split = 1u << core.size();
  for (unsigned mask = 0; mask < split * 2; ++mask) {
    channel::DebugTopics channel;
    debugtopics::PluginTopics plugins;
    std::vector<std::string> warnings;
    bool channelOverflow = false;
    plugins.send = [&](const std::string& text) {
      const auto result = channel.accept(text, false);
      channelOverflow |= result.reason == "too-many-topics";
      return result.kind == channel::DebugResult::kDeclared;
    };
    plugins.warn = [&](const std::string& text) { warnings.push_back(text); };
    for (unsigned i = 0; i < core.size(); ++i) if (mask & (1u << i)) CHECK(channel.accept(core[i], false).kind == channel::DebugResult::kDeclared);
    if (mask & split) {  // overflow across multiple manifests must share the channel's capacity
      auto half = declarations;
      half.erase(half.begin() + 32, half.end());
      plugins.configure("input", "tracker", half.dump());
      plugins.configure("display", "display", half.dump());
    } else plugins.configure("input", "tracker", declarations.dump());
    CHECK(!warnings.empty());
    bool overflow = channelOverflow;
    for (const auto& warning : warnings) if (warning.find("too-many-topics") != std::string::npos) overflow = true;
    CHECK(overflow);
    for (unsigned i = 0; i < core.size(); ++i) if (!(mask & (1u << i))) CHECK(channel.accept(core[i], i == 2 || i == 5).kind == channel::DebugResult::kDeclared);
    CHECK(channel.topicCount() == 64);
    CHECK(channel.accept(json{{"op", "declare"}, {"topic", "app.overflow"}, {"title", "T"}, {"group", "App"}, {"kind", "metrics"}, {"fields", json::array()}}.dump()).reason == "too-many-topics");
    for (const auto& declaration : core) {
      const std::string topic = json::parse(declaration)["topic"];
      CHECK(channel.accept(json{{"op", "data"}, {"topic", topic}, {"t", 0}, {"values", json::object()}}.dump(), false).kind == channel::DebugResult::kData);
    }
  }
}
static void testSharedTopicRate() {
  channel::DebugTopics channel;
  debugtopics::PluginTopics plugins;
  unsigned data = 0, warnings = 0;
  plugins.send = [&](const std::string& text) {
    const auto result = channel.accept(text, false);
    if (result.kind == channel::DebugResult::kData) ++data;
    return result.kind != channel::DebugResult::kRejected;
  };
  plugins.isWatched = [&](const std::string& topic) { return channel.watched(topic); };
  plugins.warn = [&](const std::string&) { ++warnings; };
  const std::string declaration = R"([{"topic":"rate","title":"Rate","group":"Input","kind":"metrics","fields":[]}])";
  plugins.configure("front", "tracker", declaration);
  plugins.configure("back", "tracker", declaration);
  channel.setWatch(1, {"plugin.tracker.rate", "plugin.other.rate"});
  for (int i = 0; i < 30; ++i) {
    plugins.publish("front", "rate", "{}", i);
    plugins.publish("back", "rate", "{}", i);
  }
  CHECK(data == 30 && warnings == 1);
  CHECK(plugins.dropped("front", "rate") == 30 && plugins.dropped("back", "rate") == 30);
  plugins.configure("third", "tracker", declaration);  // redeclaration must not reset shared history
  plugins.publish("third", "rate", "{}", 30);
  CHECK(data == 30 && plugins.dropped("third", "rate") == 31 && warnings == 1);
  plugins.publish("back", "rate", "{}", 13);  // a delayed callback cannot reset the shared history
  CHECK(data == 30 && plugins.dropped("front", "rate") == 32 && warnings == 1);
  plugins.configure("other", "other", declaration);
  plugins.publish("other", "rate", "{}", 30);
  CHECK(data == 31 && plugins.dropped("other", "rate") == 0);
  plugins.publish("back", "rate", "{}", 1000);
  CHECK(data == 32);
}
static int sampleServer() {
  channel::Server server;
  CHECK(server.start());
  debugtopics::PluginTopics topics;
  topics.send = [&](const std::string& message) { return server.publishDebug(message); };
  topics.isWatched = [&](const std::string& topic) { return server.debugWatched(topic); };
  nlohmann::json manifest;
  std::ifstream file(XRB_SAMPLE_MANIFEST); file >> manifest;
  topics.configure("hand-tracking", "input-hands", manifest["debugTopics"].dump());
  providers::Sink sink;
  sink.debug = [&](const std::string& source, const std::string& local, const std::string& value) { topics.publish(source, local, value, channel::hostTimeMs()); };
  sink.debugWatched = [&](const std::string& source, const std::string& local) { return topics.watched(source, local); };
  wchar_t exe[MAX_PATH]; GetModuleFileNameW(nullptr, exe, MAX_PATH);
  const std::wstring directory = std::wstring(exe).substr(0, std::wstring(exe).find_last_of(L"\\/"));
  plugins::Catalog catalog; catalog.scan({directory + L"\\test-plugins"});
  providers::Input input; std::string error;
  CHECK(providers::createInput("hand-tracking", catalog, "{}", &sink, &input, &error));
  CHECK(providers::startInput(input, sink));
  std::cout << "@channel " << server.url() << std::endl;
  std::string stop; std::getline(std::cin, stop);
  input.api->stop(input.self); input.reset(); server.stop();
  return 0;
}
int main(int argc, char** argv) try {
  if (argc == 2 && std::string(argv[1]) == "--sample-server") return sampleServer();
  testCoreCapacity();
  testSharedTopicRate();
  channel::DebugTopics channel;
  debugtopics::PluginTopics topics;
  unsigned warnings = 0;
  topics.send = [&](const std::string& message) { return channel.accept(message, false).kind != channel::DebugResult::kRejected; };
  topics.isWatched = [&](const std::string& name) { return channel.watched(name); };
  topics.warn = [&](const std::string&) { ++warnings; };
  const std::string declarations = R"([{"topic":"session","title":"Device","group":"Input","kind":"metrics","fields":[{"key":"hz"}]}])";
  topics.configure("provider", "tracker", declarations);
  topics.configure("other", "other", declarations);
  CHECK(channel.topicCount() == 2);
  CHECK(!topics.watched("provider", "session"));
  topics.publish("provider", "session", R"({"hz":12})", 0);
  CHECK(!channel.latestData("plugin.tracker.session"));
  channel.setWatch(1, {"plugin.tracker.session", "plugin.other.session"});
  CHECK(topics.watched("provider", "session"));
  CHECK(!topics.watched("provider", "plugin.other.session"));
  topics.publish("provider", "missing", "{}", 0);
  topics.publish("provider", "missing", "{}", 0);
  CHECK(warnings == 1);
  // A worker publishes a borrowed buffer; mutation after return cannot change retained data.
  std::thread worker([&] { std::string value = R"({"hz":42})"; topics.publish("provider", "session", value, 0); value.assign("{}"); }); worker.join();
  CHECK(nlohmann::json::parse(*channel.latestData("plugin.tracker.session"))["values"]["hz"] == 42);
  CHECK(!channel.latestData("core.session"));
  for (unsigned i = 0; i < 35; ++i) topics.publish("provider", "session", R"({"hz":60})", i);
  CHECK(topics.dropped("provider", "session") == 6);
  CHECK(warnings == 2);
  topics.publish("provider", "session", std::string(16385, ' '), 1001);
  topics.publish("provider", "session", std::string(16385, ' '), 1001);
  CHECK(warnings == 3 && topics.dropped("provider", "session") == 8);
  topics.publish("other", "session", R"({"hz":7})", 1001);
  CHECK(channel.latestData("plugin.other.session"));
  topics.publish("provider", "session", R"({"hz":8})", 1001);
  CHECK(nlohmann::json::parse(*channel.latestData("plugin.tracker.session"))["values"]["hz"] == 8);
  CHECK(channel.accept(R"({"op":"data","topic":"plugin.tracker.session","t":0,"values":{}})").reason == "namespace");
  CHECK(!channel::validDebugTopic("plugin.tracker"));
  topics.configure("burst", "burst", declarations);
  channel.setWatch(2, {"plugin.burst.session"});
  topics.publish("burst", "session", "{}", 0);
  for (int i = 0; i < 29; ++i) topics.publish("burst", "session", "{}", 999);
  topics.publish("burst", "session", "{}", 1000);
  topics.publish("burst", "session", "{}", 1000);
  CHECK(topics.dropped("burst", "session") == 1);  // rolling-second cap, not a boundary burst
  topics.publish("burst", "session", "[]", 2001);
  CHECK(topics.dropped("burst", "session") == 2);
  // Actual loader and create/start path, DLL built using the frozen ABI 1.0 definitions.
  wchar_t exe[MAX_PATH]; GetModuleFileNameW(nullptr, exe, MAX_PATH);
  const std::wstring directory = std::wstring(exe).substr(0, std::wstring(exe).find_last_of(L"\\/"));
  plugins::Catalog catalog; catalog.scan({directory + L"\\test-plugins"});
  CHECK(catalog.find(XRB_ROLE_INPUT, "legacy"));
  providers::Sink sink;
  int state = -1;
  sink.inputStatus = [&](int value, float, const std::string&) { state = value; };
  providers::Input input; std::string error;
  CHECK(providers::createInput("legacy", catalog, "{}", &sink, &input, &error));
  CHECK(providers::startInput(input, sink) && state == XRB_INPUT_RUNNING);
  input.reset();
  // The appended callbacks are wired for every role via Bridge, with the provider identity fixed.
  sink.debug = [&](const std::string& source, const std::string& local, const std::string& value) { topics.publish(source, local, value, 2002); };
  sink.debugWatched = [&](const std::string& source, const std::string& local) { return topics.watched(source, local); };
  providers::Bridge bridge("provider", &sink);
  CHECK(bridge.host()->size == sizeof(XrbHost) && bridge.host()->debug_watched(bridge.host()->ctx, "session"));
  bridge.host()->publish_debug(bridge.host()->ctx, "session", R"({"hz":91})");
  CHECK(nlohmann::json::parse(*channel.latestData("plugin.tracker.session"))["values"]["hz"] == 91);
  std::cout << "plugin debug topics: passed\n";
  return 0;
} catch (const std::exception& error) {
  std::cerr << "FAIL: " << error.what() << '\n';
  return 1;
}
