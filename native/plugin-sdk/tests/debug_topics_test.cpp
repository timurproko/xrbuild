#include "debug_topics.h"
#include "host_channel.h"
#include "providers.h"
#include "json_util.h"
#include <iostream>
#include <thread>
#include <stdexcept>
#include <fstream>
#define CHECK(x) do { if (!(x)) throw std::runtime_error(#x); } while (0)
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
int main(int argc, char** argv) {
  if (argc == 2 && std::string(argv[1]) == "--sample-server") return sampleServer();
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
}
