// app-host: the XR Build host. Shows a web app on a display (3D or a window) with hand input, each
// provided by a plugin or a built-in provider (see providers.h, plugins.h).
//
//   app-host.exe --url=<url>             show a page
//   app-host.exe --app-dir=<folder>      show <folder>/index.html (served as https://app.local/)
//   app-host.exe --title=<app name>      set the native window title (default: App)
//   app-host.exe --display=<name>        desktop (built in) or a display plugin; --input=, --platform= likewise
//   app-host.exe --plugin.<name>.<key>=<value>   configuration for one provider
//   app-host.exe --view=2d               start a stereo display in 2D (mono page); the view can be
//                                        switched between 2D and 3D while the app runs (channel kSetView)
//   app-host.exe --camera-projection=orthographic  start the managed app camera in Orthographic mode
//   app-host.exe --list-plugins          print the available providers ("@plugins {json}") and exit
//
// Frame: Chromium renders the page (2 x eye width side by side for a stereo display) into a shared
// D3D11 texture -> Presenter copies it and draws it on the display's monitor -> on a 3D display its
// runtime turns that window into the 3D image.
#include <windows.h>
#include <objbase.h>
#include <mmsystem.h>
#include <shellapi.h>
#include <shlobj.h>

#include <atomic>
#include <cctype>
#include <algorithm>
#include <chrono>
#include <thread>
#include <cstring>
#include <limits>
#include <stdexcept>
#include <memory>
#include <unordered_map>
#include <vector>

#include "app_icon.h"
#include "builtin_placement.h"
#include "app_scheme.h"
#include "args.h"
#include "debug_topics.h"
#include "frame_governor.h"
#include "frame_pacer.h"
#include "present_gate.h"
#include "machine_counters_win.h"
#include "machine_topics.h"
#include "debug_shortcut.h"
#include "hand_recording.h"
#include "raw_hand_publications.h"
#include "packaged_mesh.h"
#include "verified_runtime.h"
#include "mesh_page_bridge.h"
#include "host_page_channel.h"
#include "include/cef_parser.h"
#include "prerequisite_lifecycle.h"
#include "mesh_prerequisite_gate.h"
#include "../../provider-session/acquisition.h"
#include "host_channel.h"
#include "host_config.h"
#include "hand_profile.h"
#include "cef_client.h"
#include "include/cef_task.h"
#include "include/wrapper/cef_closure_task.h"
#include "include/base/cef_callback.h"
#include "log.h"
#include "plugins.h"
#include "presenter.h"
#include "providers.h"
#include "status_report.h"
#include "video_recorder.h"

#include <mutex>

// Hybrid-graphics laptops: run on the discrete GPU. Chromium's GPU process is this
// same exe, so these exports also steer it (without them it may render on the iGPU).
extern "C" {
__declspec(dllexport) DWORD NvOptimusEnablement = 1;
__declspec(dllexport) int AmdPowerXpressRequestHighPerformance = 1;
}

// Last-chance crash report: which module faulted and where, so field logs are useful.
static LONG WINAPI logCrash(EXCEPTION_POINTERS* ep) {
  void* at = ep->ExceptionRecord->ExceptionAddress;
  HMODULE mod = nullptr;
  wchar_t name[MAX_PATH] = L"?";
  if (GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCWSTR)at, &mod))
    GetModuleFileNameW(mod, name, MAX_PATH);
  LOGI("[host] CRASH 0x%08lX at %s+0x%llX (thread %lu)", ep->ExceptionRecord->ExceptionCode, narrow(name).c_str(),
       (unsigned long long)((char*)at - (char*)mod), GetCurrentThreadId());
  logx::close();
  return EXCEPTION_CONTINUE_SEARCH;
}

static std::wstring exeDir() {
  wchar_t p[MAX_PATH];
  GetModuleFileNameW(nullptr, p, MAX_PATH);
  std::wstring s(p);
  return s.substr(0, s.find_last_of(L"\\/"));
}

static std::vector<std::wstring> pluginRoots(const std::wstring& dir, const HostArgs& args) {
  std::vector<std::wstring> roots{dir + L"\\plugins"};
  roots.insert(roots.end(), args.pluginDirs.begin(), args.pluginDirs.end());
  return roots;
}

// Providers compiled into the host, listed next to the plugins.
static std::vector<plugins::Builtin> builtinProviders() { return providers::builtins(); }

static std::string fileUrl(const std::wstring& path) {
  std::string p = narrow(path);
  for (char& c : p)
    if (c == '\\') c = '/';
  return "file:///" + p;
}

int main() {
  const auto deliveredBootstrap = deliveredinput::environment();
  const auto rawBootstrap = rawhands::environment(); // Clear before any browser/provider child can inherit it.
  const auto recordedBootstrap = recordedinput::environment();
  wchar_t timelineTicket[33]{};
  const DWORD timelineTicketSize = GetEnvironmentVariableW(L"APP_HAND_TIMELINE_TICKET", timelineTicket, _countof(timelineTicket));
  if (timelineTicketSize) SetEnvironmentVariableW(L"APP_HAND_TIMELINE_TICKET", nullptr);
  // A managed run on a chosen screen: the panel waits for one line with this token (builtin_placement.h).
  wchar_t placementTicket[65]{};
  const bool placementAsked = GetEnvironmentVariableW(L"APP_MONITOR_PLACEMENT", placementTicket, _countof(placementTicket)) > 0;
  if (placementAsked) SetEnvironmentVariableW(L"APP_MONITOR_PLACEMENT", nullptr);
  int argc = 0;
  wchar_t** argv = CommandLineToArgvW(GetCommandLineW(), &argc);

  // Chromium's sub-processes are this exe: they must branch off before anything else.
  std::wstring gpuFlag;
  bool gpu = !(rawFlag(argc, argv, L"gpu", &gpuFlag) && gpuFlag == L"0");
  CefMainArgs cefArgs(GetModuleHandleW(nullptr));
  CefRefPtr<HostApp> cefApp(new HostApp(gpu));
  if (int code = CefExecuteProcess(cefArgs, cefApp, nullptr); code >= 0) return code;
  // Only the browser process gets here: plugins are never loaded into CEF's sub-processes.

  // --export-eye=left|right --export-in=<mp4> --export-out=<mp4>: re-encodes one eye of a recorded clip and exits. The control
  // panel runs it as its own process, so a saved clip can be exported with no app running.
  if (std::wstring eyeFlag, inFlag, outFlag; rawFlag(argc, argv, L"export-eye", &eyeFlag)) {
    rawFlag(argc, argv, L"export-in", &inFlag);
    rawFlag(argc, argv, L"export-out", &outFlag);
    std::string why;
    const HRESULT com = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    const bool ok = (eyeFlag == L"left" || eyeFlag == L"right") && !inFlag.empty() && !outFlag.empty() && videorec::exportEye(inFlag, outFlag, eyeFlag == L"right", &why);
    if (SUCCEEDED(com)) CoUninitialize();
    const std::string reason = ok ? std::string() : why.empty() ? std::string("The export needs an eye, an input and an output.") : why;
    printf("@video %s\n", nlohmann::json{{"event", "exported"}, {"ok", ok}, {"reason", reason}}.dump().c_str());
    fflush(stdout);
    LocalFree(argv);
    return ok ? 0 : 1;
  }

  // --list-plugins: a query for tools (the control panel); it runs beside a running host.
  if (const HostArgs early = parseArgs(argc, argv); early.listPlugins) {
    plugins::Catalog catalog;
    catalog.scan(pluginRoots(exeDir(), early));
    const std::string inventory = plugins::catalogJson(catalog, builtinProviders());
    printf("@plugins {\"handAcquisition\":1,\"rawHandPublications\":1,%s\n", inventory.c_str() + 1);  // Only this host entry implements the early acquisition gate.
    fflush(stdout);
    LocalFree(argv);
    return 0;
  }

  // GUI-subsystem exe that never joins a console: a console's Ctrl+C or close kills every
  // process attached to it at once, which skipped the display's exit when a station agent's
  // console was stopped and left a 3D display in 3D. Logs go to the log file.

  // Chromium's helper processes are our children: put the whole tree in a job that
  // the OS closes when this process dies, so a crash never leaves helpers behind.
  if (HANDLE job = CreateJobObjectW(nullptr, nullptr)) {
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION li{};
    li.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    SetInformationJobObject(job, JobObjectExtendedLimitInformation, &li, sizeof(li));
    AssignProcessToJobObject(job, GetCurrentProcess());  // handle intentionally kept open until exit
  }

  // One host per machine: a second copy would fight over the display, the cameras and
  // Chromium's cache, so it leaves immediately without touching any of them.
  HANDLE instance = CreateMutexW(nullptr, TRUE, L"Local\\XRHostRuntime");
  if (instance && GetLastError() == ERROR_ALREADY_EXISTS) {
    fprintf(stderr, "app-host is already running\n");
    TerminateProcess(GetCurrentProcess(), 3);
  }

  // Capability marker distinguishes an updated input-free host from legacy hosts that cannot arbitrate cameras.
  HANDLE handsLeaseCapability = CreateEventW(nullptr, TRUE, TRUE, L"Local\\XRHostRuntimeHandsLeaseV1");
  (void)handsLeaseCapability;  // Intentionally held until host process exit, like the full-host singleton.
  acquisition::Lease handAcquisition;
  const std::wstring manifestPath = exeDir() + L"\\app.json";
  const DWORD manifestAttributes = GetFileAttributesW(manifestPath.c_str());
  const DWORD manifestError = manifestAttributes == INVALID_FILE_ATTRIBUTES ? GetLastError() : ERROR_SUCCESS;
  const bool noManifest = manifestAttributes == INVALID_FILE_ATTRIBUTES &&
      (manifestError == ERROR_FILE_NOT_FOUND || manifestError == ERROR_PATH_NOT_FOUND);
  nlohmann::json earlyConfig;
  std::string earlyError;
  const bool manifestRead = !noManifest && hostcfg::loadFile(manifestPath, &earlyConfig, &earlyError);
  const auto storage = manifestRead ? hostcfg::readPackageStorage(earlyConfig) : hostcfg::PackageStorage{};
  const auto failStorage = [&](const std::string& reason) {
    std::fprintf(stderr, "app storage: %s\n", reason.c_str());
    const HostArgs early = parseArgs(argc, argv);
    if (early.status != "stdout") MessageBoxW(nullptr, widen(reason).c_str(), L"App storage", MB_OK | MB_ICONERROR);
    LocalFree(argv);
    return 4;
  };
  if (!noManifest && !manifestRead) return failStorage("The package configuration is unreadable or invalid.");
  if (storage.present && !storage.valid) return failStorage("The package storage identity is invalid.");
  if (storage.present && CompareStringOrdinal(logx::executableStem().c_str(), -1, widen(storage.packageId).c_str(), -1, TRUE) != CSTR_EQUAL)
    return failStorage("The package executable does not match its storage identity.");
  bool dataFolderRejected = false;
  const std::wstring packageFolder = widen(hostcfg::earlyDataFolder(manifestPath, &dataFolderRejected));
  logx::DataMove dataMove = logx::DataMove::None;
  std::wstring dataDir;
  const DWORD dataOverrideSize = GetEnvironmentVariableW(L"APP_HOST_DATA_DIR", nullptr, 0);
  const bool dataOverride = dataOverrideSize > 0;
  if ((storage.present || noManifest) && dataOverrideSize > MAX_PATH)
    return failStorage("The panel data override is too long.");
  if (dataOverride || (!storage.present && !noManifest)) dataDir = logx::dataDir(packageFolder, &dataMove);
  else {
    const bool low = storage.present && !storage.domain.empty();
    const std::wstring group = low ? widen(storage.domain) : L"Apps";
    const std::wstring id = storage.present ? widen(storage.packageId) : L"Host";
    std::string error;
    if (!logx::knownStorageDir(low, group, id, &dataDir, &error, storage.present)) return failStorage(error);
  }
  const std::wstring logDir = logx::logDir(dataDir);
  logx::open(logDir);
  SetUnhandledExceptionFilter(logCrash);
  const HostArgs args = parseArgs(argc, argv);
  const std::wstring dir = exeDir();
  LOGI("[host] app-host start, exe dir %s", narrow(dir).c_str());
  LOGI("[host] data %s, logs %s", narrow(dataDir).c_str(), narrow(logDir).c_str());
  if (dataFolderRejected) LOGI("[host] app.json dataFolder is not a plain folder name; using the app's own folder");
  if (dataMove == logx::DataMove::Moved) LOGI("[host] moved the app's earlier data folder into the shared data folder");
  else if (dataMove == logx::DataMove::Conflict) LOGI("[host] the shared data folder already has this app; the earlier folder was left as it is");
  else if (dataMove == logx::DataMove::Failed) LOGI("[host] could not move the app's earlier data folder; still using it");
  plugins::Catalog catalog;
  catalog.scan(pluginRoots(dir, args));

  std::atomic<bool> quit{false};
  int exitCode = 0;
  const bool iconRender = !args.renderIcon.empty();
  // core.machine: samples on its own thread and publishes into the channel; stopped before the channel.
  machine::MachineTopic machineTopic;
  // Declared before the providers: their callbacks publish here, and they are destroyed after them.
  channel::Server chan;
  rawhands::Observer rawObserver;
  std::unique_ptr<handtimeline::Trace> timeline;
  // Before the providers: their timing callbacks run until the providers are destroyed, on every exit path.
  framegov::Governor governor;
  // Host-driven page frames (Sync render with tracking): tracker threads report pass ends here and wake the main loop.
  framepace::Pacer pacer;
  struct WakeEvent {
    HANDLE handle = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    ~WakeEvent() { CloseHandle(handle); }
  } trackerWake;
  std::atomic<bool> externalFrames{false};
  HandRecorder recorder;
  PackagedMesh packagedMesh;
  std::shared_ptr<prerequisite::Lifecycle> prerequisiteLifecycle;
  prerequisite::Dialog prerequisiteDialog;
  std::atomic<int> handState{-1};  // XRB_INPUT_* of the input provider, -1 = no status yet
  std::atomic<int> handCount{0};
  std::atomic<float> handsHz{0};
  std::string platformName;  // the platform provider ("" standalone), set before it starts
  // kPlatform: the station's configure parameters (a JSON object) for the page, newest kept for late pages.
  auto publishPlatform = [&chan, &platformName](const std::string& params) {
    nlohmann::json p = nlohmann::json::parse(params.empty() ? "{}" : params, nullptr, false);
    const std::string m = nlohmann::json{{"name", platformName}, {"params", p.is_object() ? p : nlohmann::json::object()}}
                            .dump(-1, ' ', false, nlohmann::json::error_handler_t::replace);  // never throws (no exceptions here)
    chan.publish(channel::kPlatform, m.data(), m.size());
  };
  auto publishStatus = [&chan, &recorder](int s, float hz, const std::string& text) {
    const std::vector<uint8_t> p = channel::encodeStatus(s, hz, text);
    const std::vector<uint8_t> msg = chan.publish(channel::kStatus, p.data(), p.size());
    recorder.write(msg.data(), msg.size());
  };
  // What the host does with provider callbacks (any thread).
  providers::Sink sink;
  debugtopics::PluginTopics pluginTopics;
  debugtopics::InputInUse inputInUse;  // configured with the inputs below, before any input starts
  pluginTopics.send = [&](const std::string& message) { return chan.publishDebug(message); };
  pluginTopics.isWatched = [&](const std::string& topic) { return chan.debugWatched(topic); };
  pluginTopics.warn = [](const std::string& text) { LOGI("[debug warn] %s", text.c_str()); };
  sink.debug = [&](const std::string& source, const std::string& topic, const std::string& values) {
    pluginTopics.publish(source, topic, values, channel::hostTimeMs());
  };
  sink.debugWatched = [&](const std::string& source, const std::string& topic) { return pluginTopics.watched(source, topic); };
  sink.log = [](const std::string& source, int level, const std::string& text) {
    // "[<plugin> debug]": the panel hides a plugin's debug output unless asked for.
    LOGI("[%s%s] %s", source.c_str(), level >= XRB_LOG_ERROR ? " error" : level == XRB_LOG_WARN ? " warn" : level <= XRB_LOG_DEBUG ? " debug" : "",
         text.c_str());
  };
  auto publishHands = [&](const XrbHandFrame& f, uint32_t source, uint32_t publication) {
    handCount = (int)f.count;
    handsHz = f.tracking_hz;
    const std::vector<uint8_t> payload = channel::encodeHands(f);
    const std::vector<uint8_t> msg = chan.publish(channel::kHands, payload.data(), payload.size());
    if (publication && msg.size() >= sizeof(channel::Header)) {
      channel::Header header{};
      memcpy(&header, msg.data(), sizeof(header));
      timeline->put({handtimeline::wire, source, publication, header.seq, 0, header.hostTimeMs});
    }
    recorder.write(msg.data(), msg.size());
  };
  sink.inputStatus = [&](int s, float hz, const std::string& text) {
    handState = s;
    handsHz = hz;
    LOGI("[hands] %s", text.c_str());
    publishStatus(s, hz, text);
  };
  // Image streams run with --camera-view=on while a kSetCameras asked for them or a channel client
  // watches the core.cameras debug topic; switched without restart.
  std::atomic<bool> cameraStream{debugtopics::cameraStreamWanted(args.cameraView, args.cameraStream, false)};
  std::mutex cameraMutex;
  bool setCamerasWant = args.cameraStream;  // under cameraMutex
  auto updateCameraStream = [&] {
    std::lock_guard<std::mutex> g(cameraMutex);
    const bool on = debugtopics::cameraStreamWanted(args.cameraView, setCamerasWant, chan.debugWatched("core.cameras"));
    if (cameraStream.exchange(on) != on) LOGI("[host] camera images %s", on ? "on" : "off");
  };
  sink.image = [&](const XrbImage& image) {
    if (!cameraStream.load()) return;
    std::vector<uint8_t> p;
    channel::MessageType type;
    if (channel::encodeImage(image, &p, &type)) chan.publish(type, p.data(), p.size());
  };
  sink.lifecycle = [&](int event, const std::string& json) {
    switch (event) {
      case XRB_LIFECYCLE_CONFIGURE:
        LOGI("[platform] configure %s", json.c_str());
        publishPlatform(json);
        break;
      case XRB_LIFECYCLE_PLAY: LOGI("[platform] play"); break;
      default:  // stop, exit, lost: the clean exit
        LOGI("[platform] %s: stopping", event == XRB_LIFECYCLE_STOP ? "stop" : event == XRB_LIFECYCLE_EXIT ? "exit" : "station lost");
        quit = true;
    }
  };
  providers::Display display;
  std::vector<std::unique_ptr<providers::Input>> inputs;
  std::vector<std::unique_ptr<providers::Sink>> inputSinks;
  std::mutex inputMutex;
  std::vector<std::unordered_map<int32_t, int32_t>> inputIds;
  std::vector<int> inputCounts, inputStates;
  std::vector<float> inputRates;
  int32_t nextHandId = 0;
  bool inputsStopped = false;
  providers::Platform platform;
  bool managedMonitor = false;
  auto reportPlacement = [&](placement::Outcome outcome) {
    LOGI("[host] selected monitor: %s", placement::text(outcome));
    const std::string launch = narrow(placementTicket);
    if (!placement::validLaunch(launch)) return;
    printf("%s\n", placement::record(launch, outcome).c_str());
    fflush(stdout);
  };
  try {
    // ---- which provider runs each role, and their configuration
    nlohmann::json fileCfg = nlohmann::json::object();
    {
      // A package names its configuration app.json.
      std::wstring cfgPath = args.configFile;
      if (cfgPath.empty()) cfgPath = dir + L"\\app.json";
      std::string err;
      if (hostcfg::loadFile(cfgPath, &fileCfg, &err)) LOGI("[host] config %s", narrow(cfgPath).c_str());
      else if (!err.empty()) throw std::runtime_error("config " + narrow(cfgPath) + ": " + err);
      else if (!args.configFile.empty()) throw std::runtime_error("config " + narrow(cfgPath) + " not found");
    }
    handprofile::State handProfileState;
    std::mutex handProfileMutex;
    if (fileCfg.contains("handProfileRun")) {
      if (!handprofile::validEnvelope(fileCfg["handProfileRun"])) throw std::runtime_error("invalid managed Hands profile");
      handProfileState.current = fileCfg["handProfileRun"];
    }
    if (fileCfg.contains("handProfile") && !handprofile::validProfile(fileCfg["handProfile"])) throw std::runtime_error("invalid portable Hands profile");
    hostcfg::Selection sel = hostcfg::selectRoles(fileCfg, args);
    // The frame-rate governor: on unless --frame-governor=off, or the Run setting / config file says "frameGovernor": false.
    governor.setEnabled(hostcfg::frameGovernorEnabled(fileCfg, args));
    governor.setTuning(hostcfg::frameGovernorTuning(fileCfg));
    LOGI("[host] frame governor %s, lowest %d fps, tracking target %d fps, step %d fps", governor.enabled() ? "on" : "off", governor.tuning().floorFps, governor.tuning().targetHz, governor.tuning().stepFps);
    if (iconRender) {
      sel = {"none", "desktop", "", ""};  // an icon render is a build step: no device, no station
      sel.view = args.view;
      sel.cameraProjection = args.cameraProjection;
    }
    if (!sel.inputs.empty()) {
      std::string reason;
      if (!handAcquisition.open(&reason)) throw std::runtime_error(reason);
      wchar_t ticket[65]{};
      const DWORD ticketSize = GetEnvironmentVariableW(L"APP_HAND_LEASE_TICKET", ticket, 65);
      SetEnvironmentVariableW(L"APP_HAND_LEASE_TICKET", nullptr);
      const std::string owner = "App " + narrow(args.title);
      const bool acquired = ticketSize > 0 && ticketSize < 65
        ? acquisition::acceptHandoff(handAcquisition, ticket, owner, &reason)
        : ticketSize == 0 && handAcquisition.take(owner, &reason);
      if (!acquired) throw std::runtime_error(reason.empty() ? "Invalid hand acquisition handoff" : reason);
    }
    std::string inputNames;
    for (const auto& name : sel.inputs) inputNames += (inputNames.empty() ? "" : ", ") + name;
    LOGI("[host] display %s, inputs %s, platform %s", sel.display.c_str(), inputNames.empty() ? "none" : inputNames.c_str(), sel.platform.empty() ? "none" : sel.platform.c_str());
    // Only selected native providers receive the manifest's declarations. Provider names may
    // differ from the owning manifest id; that mapping is supplied by the panel/package.
    const auto debugConfig = fileCfg.find("debugTopics");
    if (debugConfig != fileCfg.end() && debugConfig->is_object()) {
      std::vector<std::string> selected = sel.inputs;
      selected.insert(selected.end(), {sel.display, sel.displayFallback, sel.platform});
      for (const auto& source : selected) {
        const auto entry = debugConfig->find(source);
        if (entry == debugConfig->end() || !entry->is_object()) continue;
        const auto topics = entry->find("topics");
        if (topics != entry->end()) pluginTopics.configure(source, jsonOr(*entry, "id", ""), topics->dump());
      }
    }
    // What each selected input's plugin settings say it reports using, for the Debug cards (core.session).
    const auto inUseConfig = fileCfg.find("inUse");
    if (inUseConfig != fileCfg.end()) inputInUse.configure(*inUseConfig, sel.inputs);
    // ---- the screen this run was started for (managed desktop runs only)
    for (const auto& option : args.pluginOptions)
      if (option.plugin == "desktop" && option.key.rfind("managedMonitor", 0) == 0) throw std::runtime_error("the selected monitor cannot be set by an option");
    const nlohmann::json desktopConfig = hostcfg::pluginConfig(fileCfg, "desktop", args);
    managedMonitor = desktopConfig.contains("managedMonitor");
    const std::string monitorKey = managedMonitor ? jsonOr(desktopConfig, "managedMonitor", std::string()) : "";
    if (managedMonitor || placementAsked) {
      if (!managedMonitor || sel.display != "desktop" || iconRender || args.background) {
        reportPlacement(placement::Outcome::unavailable);
        throw std::runtime_error("the selected monitor cannot be confirmed for this run");
      }
      sel.displayFallback.clear();
    }
    auto configFor = [&](const std::string& name) {
      nlohmann::json c = hostcfg::pluginConfig(fileCfg, name, args);
      std::wstring pluginDir = dir;
      for (const plugins::Plugin& p : catalog.all())
        if (name == p.info.name) pluginDir = p.dir;
      c["host"] = {{"exeDir", narrow(dir)}, {"dataDir", narrow(dataDir)}, {"pluginDir", narrow(pluginDir)},
                  {"debugImages", args.cameraView}, {"view", sel.view}};
      return c.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace);
    };

    // ---- display
    // stereo: the page is side by side and shown in 3D; on a switchable display it can change while
    // the app runs (the page or the control panel asks over the channel).
    XrbDisplayInfo dinfo{};
    std::string err;
    if (!providers::openDisplay(sel.display, sel.displayFallback, catalog, configFor, &sink, &display, &dinfo, &err)) {
      if (managedMonitor) reportPlacement(placement::resolve(monitorKey, placement::live().screens()).outcome);
      throw std::runtime_error(err);
    }
    const bool switchable = dinfo.can_switch != 0;
    bool stereo = dinfo.can_stereo && dinfo.layout == XRB_LAYOUT_SBS && sel.view != "2d";
    bool orthographic = sel.cameraProjection == "orthographic";
    RECT monitor{0, 0, args.windowW, args.windowH};
    if (dinfo.has_monitor) monitor = {dinfo.monitor_left, dinfo.monitor_top, dinfo.monitor_right, dinfo.monitor_bottom};
    // The display provider chooses whether its window is fullscreen, including in 2D.
    const bool fullscreen = dinfo.fullscreen != 0;
    if (!fullscreen) LOGI("[host] display %s: windowed 2D", display.name.c_str());

    Presenter presenter;
    if (!iconRender && !args.background && timelineTicketSize == 32 && handtimeline::validTicket(timelineTicket)) {
      try {
        timeline = std::make_unique<handtimeline::Trace>(std::filesystem::path(dataDir).make_preferred(), timelineTicket, &channel::hostTimeMs, channel::hostTimeMs());
        presenter.setHandTimeline(timeline.get());
      } catch (...) { /* A diagnostic cannot prevent launch. */ }
    }
    presenter.onResize = [&] { prerequisiteDialog.resize(); };
    presenter.onQuit = [&] { quit = true; };
    // The window exists before the display's output starts (what stereo display runtimes expect).
    bool sceneCursor = true;
    presenter.hideCursor = !sel.mouse || sceneCursor;
    presenter.leftHalf = dinfo.mono_left_half && !stereo;  // see Presenter::leftHalf
    presenter.hidden = iconRender || args.background;
    // Same icon as the package thumbnail: a package ships it as app-icon.png next to the exe. Loaded before the window
    // exists, so the window and its taskbar button start with it.
    const WindowIcons windowIcons = loadWindowIcons(args.icon.empty() ? dir + L"\\app-icon.png" : args.icon);
    presenter.iconBig = windowIcons.bigIcon;
    presenter.iconSmall = windowIcons.smallIcon;
    const auto createWindow = [&](const RECT& rect) {
      presenter.createWindow(rect, fullscreen, args.title.c_str(), display.name == "desktop",
                             display.name == "desktop" ? args.windowW : 0,
                             display.name == "desktop" ? args.windowH : 0);
      return presenter.hwnd();
    };
    if (managedMonitor) {
      // Nothing is seen and no page is loaded before the window is proven to be on the chosen screen.
      presenter.holdWindow = true;
      const placement::Outcome placed = placement::place(monitorKey, placement::live(), createWindow, [&] { presenter.showWindow(); }).outcome;
      reportPlacement(placed);
      if (placed != placement::Outcome::ok) throw std::runtime_error(placement::text(placed));
    } else {
      createWindow(monitor);
    }
    LOGI("[host] window icon %s", windowIcons.source.c_str());
    if (display.api->start(display.self, stereo ? 1 : 0, &dinfo) != 0)
      throw std::runtime_error("display " + display.name + ": " + display.error());

    int eyeW = dinfo.eye_width > 0 ? dinfo.eye_width : presenter.clientW();
    int eyeH = dinfo.eye_height > 0 ? dinfo.eye_height : presenter.clientH();
    if (args.eyeW > 0) eyeW = args.eyeW, eyeH = args.eyeH;
    int pageW = stereo ? eyeW * 2 : eyeW;
    const int pageH = eyeH;
    auto shownEyeW = [&] { return channel::shownEyeWidth(presenter.clientW(), eyeW, stereo, dinfo.mono_left_half && !stereo); };
    // Host-driven frames and the next-refresh present need a waitable swap chain, so the choice is made before the device.
    const presentgate::Path presentPath{args.presentNextRefresh, governor.enabled(), !sel.inputs.empty(), args.background, iconRender};
    presenter.waitable = presentPath.wantsWaitable();
    presenter.createDevice(pageW, pageH);
    const bool presentOnPaint = presentPath.onPaint(presenter.frameWaitable() != nullptr);
    LOGI("[host] present %s", presentPath.describe(presenter.frameWaitable() != nullptr));
    presentgate::Gate presentGate(presenter.refreshMs());
    // Sync interval 0 on the flip chain: a fresh picture replaces one still queued, so none can wait behind another.
    if (presentOnPaint) presenter.presentInterval = 0;
    // CEF's own word on when it has work, so the loop sleeps on that and on the swap chain's slot alone.
    struct CefWake {
      HANDLE handle = CreateEventW(nullptr, FALSE, FALSE, nullptr);
      std::atomic<double> dueMs{(std::numeric_limits<double>::max)()};
      ~CefWake() { CloseHandle(handle); }
    } cefWake;
    if (presentOnPaint) {
      cefApp->onScheduleWork = [&](int64_t delayMs) {
        const double at = channel::hostTimeMs() + (std::max<int64_t>)(delayMs, 0);
        double due = cefWake.dueMs.load();
        while (at < due && !cefWake.dueMs.compare_exchange_weak(due, at)) {}
        SetEvent(cefWake.handle);
      };
      timeBeginPeriod(1);
    }

    // ---- page
    std::wstring appDir;
    // Installed from a package, a station agent starts the exe without arguments: the app
    // then lives in the "app" folder next to it.
    std::wstring requestedAppDir = args.appDir;
    std::string url = hostcfg::selectUrl(fileCfg, args);
    if (requestedAppDir.empty() && url.empty() && GetFileAttributesW((dir + L"\\app\\index.html").c_str()) != INVALID_FILE_ATTRIBUTES)
      requestedAppDir = dir + L"\\app";
    if (!requestedAppDir.empty()) {
      wchar_t full[MAX_PATH * 2];
      DWORD n = GetFullPathNameW(requestedAppDir.c_str(), MAX_PATH * 2, full, nullptr);
      appDir = (n > 0 && n < MAX_PATH * 2) ? full : requestedAppDir;
      while (!appDir.empty() && (appDir.back() == L'\\' || appDir.back() == L'/')) appDir.pop_back();
      if (GetFileAttributesW((appDir + L"\\index.html").c_str()) == INVALID_FILE_ATTRIBUTES)
        throw std::runtime_error("--app-dir has no index.html: " + narrow(appDir));
    }
    if (url.empty() && !appDir.empty()) url = std::string(kAppOrigin) + "/index.html";
    if (url.empty()) url = fileUrl(dir + L"\\testpages\\sbs.html");
    if (iconRender) {
      // The app sees ?app-icon=<size> (SDK iconRender()) and shows only its icon subject.
      const size_t hash = url.find('#');
      const std::string q = std::string(url.find('?') < hash ? "&" : "?") + "app-icon=" + std::to_string(args.iconSize);
      url.insert(hash == std::string::npos ? url.size() : hash, q);
    }
    LOGI("[host] page %s, view %dx%d (%s)", url.c_str(), pageW, pageH, stereo ? "side by side" : "mono");

    CefSettings cs;
    cs.no_sandbox = true;
    cs.windowless_rendering_enabled = true;
    cs.multi_threaded_message_loop = false;
    cs.external_message_pump = presentOnPaint;
    // Icon renders keep the page's transparency; the panel always gets an opaque black page.
    const cef_color_t background = iconRender ? CefColorSetARGB(0, 0, 0, 0) : CefColorSetARGB(255, 0, 0, 0);
    cs.background_color = background;
    CefString(&cs.root_cache_path) = dataDir + L"\\cef_cache";
    CefString(&cs.cache_path) = dataDir + L"\\cef_cache";
    CefString(&cs.log_file) = logDir + L"\\cef.log";
    CefString(&cs.locale) = "en-US";
    cs.log_severity = LOGSEVERITY_WARNING;  // Chromium's own reasons end up in logs\cef.log
    cefApp->publishedContent = fileCfg.contains("handMeshAdmission") && bool(meshpage::Policy::read(fileCfg["handMeshAdmission"], url));
    if (!CefInitialize(cefArgs, cs, cefApp, nullptr)) {
      // CefGetExitCode says why (cef_resultcode_t): 21 profile in use, 24 another process owns
      // the cache, 7 missing data files, 31 invalid sandbox state, ...
      const int code = CefGetExitCode();
      const char* why = code == 21 ? "cache folder in use by another process (profile in use)"
                      : code == 24 ? "another browser process owns the cache folder (process notified)"
                      : code == 7  ? "CEF data files missing next to the exe"
                      : code == 31 ? "invalid sandbox state"
                                   : "see cef_resultcode_t";
      throw std::runtime_error("CefInitialize failed: code " + std::to_string(code) + " (" + why + "), cache " +
                               narrow(dataDir) + "\\cef_cache, elevated " + (IsUserAnAdmin() ? "yes" : "no"));
    }
    if (!appDir.empty()) registerAppScheme(appDir);

    HICON pageIconBig = nullptr, pageIconSmall = nullptr;
    CefRefPtr<HostClient> client(new HostClient(pageW, pageH));
    client->fullscreen = fullscreen;
    if (!iconRender && recordedBootstrap.is_object() && recordedBootstrap.at("root").contains("url")
        && recordedBootstrap.at("root").at("url").is_string() && recordedBootstrap.at("root").at("url").get<std::string>() == url) {
      // Compiled per-kind backends: mouse needs a mono bound surface; hands reuse the app's ingress in either view.
      // Keyboard remains unregistered. Core policy and actual runtime support still intersect these modes.
      client->recordedInputLane = recordedinput::BrowserBridge::create(recordedBootstrap,
        [&] {
          const bool available = sel.mouse && !stereo;
          return nlohmann::json::array({{{"kind", "mouse"}, {"schema", "app-mouse-v1"}, {"mode", "default"}, {"available", available},
            {"reason", available ? "" : !sel.mouse ? "mouse-disabled" : "stereo-view"}},
            {{"kind", "hands"}, {"schema", "provider-hands-v1"}, {"mode", "raw"}, {"available", !sel.inputs.empty()},
            {"reason", sel.inputs.empty() ? "hands-disabled" : ""}}});
        },
        [&](int& w, int& h) { return sel.mouse && !stereo && client->viewSize(w, h); });
      if (client->recordedInputLane) {
        client->recordedInput = client->recordedInputLane->authority();
        // Replay and observation drive the same document: replayed presses count toward capture-loss ordering too.
        // The lane is owned by the client, so the raw pointer never outlives it.
        client->recordedInputLane->onMouseTransition([c = client.get()] { if (c->deliveredInput) c->deliveredInput->mouseTransitionSent(); });
        const auto receipt = nlohmann::json{{"version", 1}, {"url", client->recordedInputLane->url()}}.dump();
        printf("@recorded-input %s\n", receipt.c_str()); fflush(stdout);
      }
    }
    client->onShellClose = [&] { quit = true; };
    // App-scoped focus/capture loss also cancels replay-owned mouse state natively; nothing is polled or activated.
    presenter.onFocus = [client](bool focused) {
      client->focus(focused);
      if (!focused && client->recordedInputLane) client->recordedInputLane->inputFocusLost();
    };
    presenter.onCaptureLost = [client] {
      client->captureLost();
      if (client->recordedInputLane) client->recordedInputLane->inputFocusLost();
    };
    client->onCursorStyle = [&](const std::string& style) {
      sceneCursor = style != "system";
      presenter.hideCursor = !sel.mouse || sceneCursor;
    };
    client->onSharedTexture = [&](HANDLE h) { presenter.copySharedTexture(h); };
    client->onSoftwareFrame = [&](const void* px, int w, int h) { presenter.copySoftwareFrame(px, w, h); };
    std::atomic<ULONGLONG> iconReadyAt{0};
    client->onConsole = [&](const std::string& m) {
      LOGI("[page] %s", m.c_str());
      if (iconRender && iconReadyAt == 0 && m.find("[app-icon] ready") != std::string::npos) iconReadyAt = GetTickCount64();
    };
    client->onLoadError = [](const std::string& m) { LOGI("[host] page load %s", m.c_str()); };
    client->onTitle = [&](const std::wstring& title) { if (!title.empty()) SetWindowTextW(presenter.hwnd(), title.c_str()); };
    client->onFavicon = [&](CefRefPtr<CefImage> image) {
      int width = 0, height = 0;
      CefRefPtr<CefBinaryValue> bitmap = image->GetAsBitmap(1.0f, CEF_COLOR_TYPE_BGRA_8888,
                                                            CEF_ALPHA_TYPE_PREMULTIPLIED, width, height);
      if (!bitmap || width <= 0 || height <= 0) return;
      std::vector<unsigned char> pixels(bitmap->GetSize());
      if (bitmap->GetData(pixels.data(), pixels.size(), 0) != pixels.size()) return;
      if (applyWindowIconPixels(presenter.hwnd(), pixels.data(), width, height, pageIconBig, pageIconSmall))
        LOGI("[host] window icon page favicon");
    };
    // Mouse on the window -> page pixels across the whole page, so that
    // (clientX - rect.left) / rect.width is the position on the panel for any canvas,
    // mono or side by side. The SDK's hand pointer follows the same rule.
    presenter.onMouse = [&](nativeinput::MouseInput in) {
      if (!sel.mouse) return;
      if (presenter.clientW() > 0) in.x = in.x * pageW / presenter.clientW();
      if (presenter.clientH() > 0) in.y = in.y * pageH / presenter.clientH();
      // Replay-owned pointer: live input only updates app-scoped resync evidence and never enters CEF.
      // Delivered live presses are tracked per button so replay adoption can cancel them natively.
      if (client->recordedInputLane) {
        recordedinput::mouse::LiveInput live;
        live.action = in.action == nativeinput::MouseAction::Down ? live.Down : in.action == nativeinput::MouseAction::Up ? live.Up
          : in.action == nativeinput::MouseAction::Wheel ? live.Wheel : live.Move;
        live.button = in.button; // left/middle/right: the same 0..2 indices as the browser `button`
        live.heldAfter = (in.flags & nativeinput::kLeftButton ? 1u : 0u) | (in.flags & nativeinput::kRightButton ? 2u : 0u) | (in.flags & nativeinput::kMiddleButton ? 4u : 0u);
        live.x = in.x; live.y = in.y;
        if (!client->recordedInputLane->liveMouse(live)) return;
      }
      client->mouse(in);
    };
    // IME composition/commit goes to the page only with app keyboard input enabled.
    presenter.onIme = [&](UINT m, WPARAM, LPARAM l) { return sel.keyboard && client->ime(presenter.hwnd(), m, l); };
    auto debugShortcut = DebugShortcut::fromConfig(fileCfg);
    presenter.onKey = [&](UINT m, WPARAM w, LPARAM l) {
      const bool character = m == WM_CHAR || m == WM_SYSCHAR;
      // TranslateMessage produces characters after the key-down, including Ctrl control codes.
      if (character && debugShortcut.held && ((l >> 16) & 0xff) == MapVirtualKeyW(debugShortcut.key, MAPVK_VK_TO_VSC)) return;
      bool toggled = false;
      if (!character && debugShortcut.consume(static_cast<int>(w), m == WM_KEYDOWN || m == WM_SYSKEYDOWN,
          (GetKeyState(VK_CONTROL) & 0x8000) != 0, (GetKeyState(VK_MENU) & 0x8000) != 0,
          (GetKeyState(VK_SHIFT) & 0x8000) != 0, (l & (1LL << 30)) != 0, &toggled, (l & (1LL << 24)) != 0,
          (GetKeyState(VK_LWIN) & 0x8000) != 0 || (GetKeyState(VK_RWIN) & 0x8000) != 0)) {
        if (toggled) { const uint8_t visible = debugShortcut.visible ? 1 : 0; chan.publish(channel::kDebugOverlay, &visible, 1); }
        return;
      }
      // Escape is a shell action even when app keyboard input is disabled.
      if (sel.keyboard || w == VK_ESCAPE) client->key(m, w, l);
    };
    CefWindowInfo wi;
    wi.SetAsWindowless(presenter.hwnd());
    wi.shared_texture_enabled = gpu;
    // CEF fixes this at browser creation, so the switch only turns pacing on when it is on at launch; switched off
    // later, the host still starts the frames, on its 60 Hz clock. Without a waitable swap chain the loop cannot wake on a tracker.
    externalFrames = governor.enabled() && presenter.frameWaitable();
    wi.external_begin_frame_enabled = externalFrames;
    // The loop sleeps for the time left to the next frame, a few milliseconds at most; the default 15.6 ms timer would turn that into skipped frames.
    if (externalFrames) timeBeginPeriod(1);
    LOGI("[host] page frames %s", externalFrames ? "driven by the host: one per published hand frame while that beats the clock, else on a 60 fps clock" : "driven by the browser's own 60 Hz timer");
    const int pageLimitFps = framegov::kTopFps;
    CefBrowserSettings bs;
    // With host-driven frames the pacer alone limits the page; the browser's own setting must not drop what it starts.
    bs.windowless_frame_rate = externalFrames ? framepace::browserFrameRate(pageLimitFps) : pageLimitFps;
    bs.background_color = background;
    // ---- host channel + window.__APP_HOST__
    // The page's performance report (heartbeat), written on a channel thread.
    std::mutex pageMutex;
    PageReport pageReport;
    std::atomic<double> lastPageFrameMs{0};
    // 2D/3D and managed-camera projection changes asked by channel clients: -1 none.
    std::atomic<int> viewRequest{-1};
    std::atomic<int> projectionRequest{-1};
    // Set once a delivered-input observer is live: its private document hook then owns Pause (kSetAppliedPause).
    std::atomic<bool> hookOwnsPause{false};
    chan.onMessage = [&](const uint8_t* d, size_t n) {
      if (n >= 16 && (d[0] == handprofile::kSetProfile || d[0] == handprofile::kAckProfile)) {
        const auto j = handprofile::decode(d, n, d[0]);
        std::lock_guard<std::mutex> g(handProfileMutex);
        if (d[0] == handprofile::kSetProfile && handProfileState.accept(j)) {
          const auto text = handProfileState.current.dump();
          chan.publish(static_cast<channel::MessageType>(handprofile::kProfile), text.data(), text.size());
        } else if (d[0] == handprofile::kAckProfile && handProfileState.acknowledge(j)) {
          const auto text = j.dump();
          chan.publish(static_cast<channel::MessageType>(handprofile::kProfileAck), text.data(), text.size());
        }
        return;
      }
      if (bool want = false; decodeSetView(d, n, &want)) {
        viewRequest = want ? 1 : 0;
        return;
      }
      if (bool want = false; decodeSetCameras(d, n, &want)) {
        {
          std::lock_guard<std::mutex> g(cameraMutex);
          setCamerasWant = want;
        }
        updateCameraStream();
        return;
      }
      if (bool want = false; decodeSetProjection(d, n, &want)) {
        projectionRequest = want ? 1 : 0;
        return;
      }
      if (bool want = false; decodeSetPause(d, n, &want)) {
        // Forwarded at once (this runs on the client's reader thread, which holds no channel lock), so the page
        // holds its frame loop on its next frame instead of after the host's next main-loop pass. A run whose
        // observer hook owns Pause never gets kPause=1: the runtime's hold would be a second, unwitnessed hold.
        if (const int value = legacyPauseValue(want, hookOwnsPause); value >= 0) { const uint8_t byte = uint8_t(value); chan.publish(channel::kPause, &byte, 1); }
        return;
      }
      for (const uint8_t type : {uint8_t(channel::kSetAppliedPause), uint8_t(channel::kAppliedPauseStatus)}) {
        std::string text;
        if (!decodeAppliedPause(d, n, type, &text)) continue;
        if (!hookOwnsPause) return;
        // The observer lives on the UI thread; the command is applied there, never on this reader thread. Its results
        // go back to this sending connection only (never broadcast or retained for page clients).
        CefPostTask(TID_UI, CefCreateClosureTask(base::BindOnce([](CefRefPtr<HostClient> client, uint8_t type, std::string text, std::weak_ptr<void> from) {
          if (!client->deliveredInput) return;
          const auto json = nlohmann::json::parse(text, nullptr, false);
          if (type == channel::kSetAppliedPause) client->deliveredInput->setAppliedPause(json, from); else client->deliveredInput->appliedPauseStatus(json, from);
        }, client, type, std::move(text), chan.sender())));
        return;
      }
      PageReport r;
      if (!decodePageFrame(d, n, &r)) return;
      std::lock_guard<std::mutex> g(pageMutex);
      pageReport = r;
      lastPageFrameMs = channel::hostTimeMs();
      governor.page(lastPageFrameMs.load(), r.fps);
    };
    chan.onDebugWatch = [&](const std::vector<std::string>&) {
      updateCameraStream();
      machineTopic.wake();
    };
    if (!chan.start()) throw std::runtime_error("host channel: cannot open a loopback socket");
    // The host's own debug topics: core.session (published below while watched) and core.cameras (the
    // image streams themselves travel as kDebugImage; watching the topic switches them on).
    chan.publishDebug(debugtopics::sessionDeclaration(inputInUse.labels()));
    if (args.cameraView) chan.publishDebug(debugtopics::camerasDeclaration());
    // core.machine: once a second while watched, on its own thread (the counters can take milliseconds).
    chan.publishDebug(machine::machineDeclaration());
    machineTopic.start(machine::windowsCounters(), [&chan] { return chan.debugWatched("core.machine"); },
                       [&chan](const std::string& data) { chan.publishDebug(data); }, [] { return channel::hostTimeMs(); },
                       [](const std::string& line) { LOGI("%s", line.c_str()); });
    // core.system: once now and again when the view changes; the channel replays it to later watchers.
    machine::SystemInfo systemInfo;
    machine::fillMachineInfo(presenter.hwnd(), &systemInfo);
    systemInfo.display = display.name;
    systemInfo.input = inputNames.empty() ? "none" : inputNames;
    auto publishSystem = [&] {
      systemInfo.windowW = presenter.clientW(), systemInfo.windowH = presenter.clientH();
      systemInfo.view = stereo ? "3D" : "2D";
      chan.publishDebug(machine::systemData(systemInfo, channel::hostTimeMs()));
    };
    chan.publishDebug(machine::systemDeclaration());
    publishSystem();
    // Tools (the control panel) read the channel address and the status lines from stdout.
    const bool statusOut = args.status == "stdout";
    if (statusOut) {
      printf("@channel %s\n", chan.url().c_str());
      fflush(stdout);
    }
    // The current view, kept as the newest kView for pages that connect later (reloads).
    auto publishView = [&] {
      struct {
        uint8_t stereo, switchable;
        uint16_t eyeW, eyeH, shownW;
      } v{(uint8_t)(stereo ? 1 : 0), (uint8_t)(switchable ? 1 : 0), (uint16_t)eyeW, (uint16_t)eyeH, (uint16_t)shownEyeW()};
      chan.publish(channel::kView, &v, sizeof(v));
    };
    auto publishProjection = [&] {
      const uint8_t value = orthographic ? 1 : 0;
      chan.publish(channel::kProjection, &value, sizeof(value));
    };
    publishView();
    publishProjection();
    { const uint8_t running = 0; chan.publish(channel::kPause, &running, 1); }
    if (debugShortcut.key) { const uint8_t hidden = 0; chan.publish(channel::kDebugOverlay, &hidden, 1); }
    platformName = sel.platform == "none" ? "" : sel.platform;
    publishPlatform("{}");
    CefRefPtr<CefDictionaryValue> info = CefDictionaryValue::Create();
    info->SetInt("version", 1);
    info->SetBool("recordedInputEnabled", client->recordedInputLane != nullptr);
    if (!deliveredBootstrap.is_null() && display.name == "desktop" && !iconRender) {
      bool admitted = false, supported = true;
      for (const auto& route : deliveredBootstrap.at("routes")) {
        if (route.at("url") == url) admitted = true;
        for (const auto& kind : route.at("enabledKinds")) if ((kind == "mouse" && !sel.mouse) || (kind == "keyboard" && !sel.keyboard)) supported = false;
      }
      if (admitted && supported) {
        try {
          auto observer = std::make_shared<deliveredinput::Browser>(deliveredBootstrap);
          observer->onControl = [&chan](const nlohmann::json& result, const std::weak_ptr<void>& to) { const auto text = result.dump(); chan.sendTo(to, channel::kPauseApplied, text.data(), text.size()); };
          if (observer->start()) {
            client->deliveredInput = observer; hookOwnsPause = true; client->focus(GetFocus() == presenter.hwnd());
            info->SetString("deliveredInputRun", deliveredBootstrap.at("runEpoch").get<std::string>());
            printf("@delivered %s\n", observer->receipt().dump().c_str()); fflush(stdout);
          }
        } catch (...) { LOGI("[host] Optional input observation unavailable"); }
      }
    }
    {
    std::lock_guard<std::mutex> g(handProfileMutex);
    if (!handProfileState.current.is_null()) {
      info->SetString("handProfileRunId", jsonOr(handProfileState.current, "runId", ""));
      const auto text = handProfileState.current.dump();
      chan.publish(static_cast<channel::MessageType>(handprofile::kProfile), text.data(), text.size());
    } else if (fileCfg.contains("handProfile")) info->SetString("handProfileJson", fileCfg["handProfile"].dump());
    }
    // Panel endpoints keep their existing owner. Provisioning is content-mode
    // independent; only the existing local app origin may receive a mesh gateway.
    // An archived runtime is only in the verified private copy: its prerequisite store waits for the copy a mesh run
    // (this app's or a published page's) verified.
    const auto verifiedRuntime = std::make_shared<VerifiedRuntime>();
    if (!fileCfg.contains("handMeshRuntime") && fileCfg.contains("handMesh") && !sel.inputs.empty() && !iconRender) {
      const auto makePrerequisite = [&](const std::wstring& meshRoot, const nlohmann::json& manifest) {
        prerequisite::Store::RuntimeRoot runtimeRoot;
        if (manifest.contains("archive")) runtimeRoot = [verifiedRuntime](const std::atomic<bool>& cancel) {
          const auto root = verifiedRuntime->wait(cancel);
          if (!root) throw prerequisite::Error(cancel ? "interrupted" : "integrity");
          return *root / L"hand-mesh";
        };
        auto store = std::make_shared<prerequisite::Store>(meshRoot, manifest, std::move(runtimeRoot));
        prerequisiteLifecycle = std::make_shared<prerequisite::Lifecycle>(manifest.at("prerequisite"),
          [store](const std::atomic<bool>& cancel) { return store->check(cancel); },
          [store](const prerequisite::Bytes& input, const std::atomic<bool>& cancel, const std::function<void(const nlohmann::json&)>& progress) { return store->install(input, cancel, progress); });
        prerequisiteLifecycle->start();
        return prerequisiteLifecycle;
      };
      if (url.rfind(std::string(kAppOrigin) + "/", 0) == 0) {
        // A hard-linked install runs from a private verified copy in this app's data folder; failures reach host.log.
        packagedMesh.configure(dataDir, [](const std::string& line) { LOGI("%s", line.c_str()); });
        packagedMesh.shareRuntime(verifiedRuntime);
        const auto descriptor = packagedMesh.start(dir, fileCfg["handMesh"], makePrerequisite);
        if (!descriptor.is_null()) fileCfg["handMeshRuntime"] = descriptor;
      } else {
        // No published-page installer/mesh authority is granted here. The same
        // host-owned prerequisite can still be checked/provisioned in its own view.
        try {
          const auto& selection = fileCfg.at("handMesh");
          if (selection.at("version") != 1 || selection.at("manifest") != "hand-mesh/mesh.json") throw prerequisite::Error("format");
          const auto bytes = prerequisite::readFile(std::filesystem::path(dir) / L"hand-mesh/mesh.json", 8 * 1024 * 1024);
          const auto manifest = nlohmann::json::parse(bytes);
          if (manifest.contains("prerequisite")) makePrerequisite((std::filesystem::path(dir) / L"hand-mesh").wstring(), manifest);
        } catch (...) { LOGI("[prerequisite] Optional setup metadata unavailable"); }
      }
    }
    // Published mesh authority is document-scoped, never an Origin-wide endpoint.
    if (!fileCfg.contains("handMeshRuntime") && fileCfg.contains("handMesh") && fileCfg.contains("handMeshAdmission") && !sel.inputs.empty() && !iconRender) {
      const auto policy = meshpage::Policy::read(fileCfg["handMeshAdmission"], url);
      CefURLParts parsed;
      if (policy && CefParseURL(url, parsed) && CefString(&parsed.spec).ToString() == policy.url) {
        auto pageMesh = std::make_shared<std::unique_ptr<PackagedMesh>>();
        auto pageChannel = std::make_shared<HostPageChannel>(chan);
        const auto selection = fileCfg["handMesh"];
        const auto prerequisiteOwner = prerequisiteLifecycle;
        client->meshPage = std::make_shared<meshpage::BrowserBridge>(policy,
          [pageMesh, selection, dir, dataDir, prerequisiteOwner, verifiedRuntime](const std::string& route, const nlohmann::json& request, auto current) {
            if (!*current) return meshpage::Reply{};
            if (!*pageMesh) {
              *pageMesh = std::make_unique<PackagedMesh>();
              (*pageMesh)->configure(dataDir, [](const std::string& line) { LOGI("%s", line.c_str()); });
              (*pageMesh)->shareRuntime(verifiedRuntime);
              const auto factory = [prerequisiteOwner, current](const std::wstring&, const nlohmann::json& manifest) -> std::shared_ptr<prerequisite::Gate> {
                if (!prerequisiteOwner || manifest.at("prerequisite") != prerequisiteOwner->metadata()) return {};
                return std::make_shared<MeshPrerequisiteGate>(prerequisiteOwner, current);
              };
              if (!(*pageMesh)->startBridge(dir, selection, [current] { return current->load(); }, factory)) return meshpage::Reply{};
            }
            const auto response = (*pageMesh)->exchange(route, request);
            return meshpage::Reply{response.status, response.state, response.statusText, response.body};
          }, [pageMesh, pageChannel] {
            pageChannel->drainRetired();
            if (*pageMesh && (*pageMesh)->stop()) pageMesh->reset();
          }, [pageChannel](const nlohmann::json& request, auto current) { return pageChannel->exchange(request, current); });
        info->SetString("meshPublishedUrl", policy.url);
      }
    }
    // Ephemeral credential is injected into this app only, never written to the package.
    if (fileCfg.contains("handMeshRuntime") && fileCfg["handMeshRuntime"].is_object()) {
      const auto mesh = fileCfg["handMeshRuntime"].dump();
      if (mesh.size() <= 512) { info->SetString("handMeshRuntimeJson", mesh); info->SetString("meshOwnerUrl", url); }
    }
    if (debugShortcut.key) info->SetString("debugJson", fileCfg["debug"].dump());
    if (timeline && timeline->active() && (url.rfind("https://app.local/", 0) == 0 || url.rfind("http://127.0.0.1:", 0) == 0)) {
      timeline->buffer().markPageTailUnknown();
      info->SetString("handTimelineUrl", url);
      info->SetDouble("handTimelineDeadline", timeline->deadline());
      client->handTimeline = timeline.get();
      client->handTimelineUrl = url;
    }
    info->SetBool("stereo", stereo);
    info->SetBool("fullscreen", fullscreen);
    info->SetBool("mouseEnabled", sel.mouse);
    if (!sel.cursor.empty()) info->SetString("cursorStyle", sel.cursor);
    if (sel.cursorScale > 0) info->SetDouble("cursorScale", sel.cursorScale);
    if (!sel.appVersion.empty()) info->SetString("appVersion", sel.appVersion);
    info->SetBool("switchable", switchable);  // the view can change at run time (see kView on the channel)
    CefRefPtr<CefDictionaryValue> panel = CefDictionaryValue::Create();
    panel->SetDouble("widthM", dinfo.width_m);
    panel->SetDouble("heightM", dinfo.height_m);
    panel->SetDouble("tiltRad", dinfo.tilt_rad);
    panel->SetInt("pixelsW", eyeW);
    panel->SetInt("pixelsH", eyeH);
    panel->SetBool("pointerSpansPanel", providers::pointerSpansPanel(dinfo));
    info->SetDictionary("display", panel);
    CefRefPtr<CefDictionaryValue> eye = CefDictionaryValue::Create();
    eye->SetInt("width", eyeW);
    eye->SetInt("height", eyeH);
    eye->SetInt("shownWidth", shownEyeW());
    info->SetDictionary("eye", eye);
    CefRefPtr<CefDictionaryValue> chanInfo = CefDictionaryValue::Create();
    chanInfo->SetString("url", chan.url());
    info->SetDictionary("channel", chanInfo);
    // The platform's name; its parameters arrive on the channel (kPlatform), as the station sends them.
    CefRefPtr<CefDictionaryValue> platformInfo = CefDictionaryValue::Create();
    platformInfo->SetString("name", platformName);
    platformInfo->SetDictionary("params", CefDictionaryValue::Create());
    info->SetDictionary("platform", platformInfo);
    CefBrowserHost::CreateBrowser(wi, client, url, bs, info, nullptr);

    // ---- input (own threads; results go straight to the channel)
    if (!args.recordHands.empty()) {
      if (recorder.open(args.recordHands)) LOGI("[hands] recording to %s", narrow(args.recordHands).c_str());
      else LOGI("[hands] cannot write %s", narrow(args.recordHands).c_str());
    }
    inputIds.resize(sel.inputs.size());
    inputCounts.assign(sel.inputs.size(), 0);
    inputStates.assign(sel.inputs.size(), -1);
    inputRates.assign(sel.inputs.size(), 0);
    if (sel.inputs.empty()) LOGI("[hands] off");
    if (rawObserver.start(rawBootstrap, sel.inputs.size())) {
      auto receipt = rawObserver.receipt(); receipt["sources"] = sel.inputs;
      printf("@rawhands %s\n", receipt.dump().c_str()); fflush(stdout);
    }
    std::vector<providers::Input*> turnInputs;  // owned by `inputs`, which outlives the presenter's callback
    for (size_t i = 0; i < sel.inputs.size(); ++i) {
      const std::string name = sel.inputs[i];
      auto source = std::make_unique<providers::Sink>(sink);
      const auto sourceId = static_cast<uint32_t>(i);
      auto live = [&, i, sourceId](const XrbHandFrame& frame, double now, uint32_t publication = 0) {
        if (governor.enabled()) governor.publication(sourceId, now, frame.capture_time_ms, frame.tracking_hz);
        // The SDK keeps hands from different messages until they time out. Give each provider's
        // local hand IDs a stable, process-wide ID so two plugins can both track hand 0.
        std::vector<XrbHand> hands;
        if (frame.count && frame.hands) hands.assign(frame.hands, frame.hands + frame.count);
        {
          std::lock_guard<std::mutex> lock(inputMutex);
          inputCounts[i] = (int)hands.size();
          int total = 0;
          for (int count : inputCounts) total += count;
          handCount = total;
          inputRates[i] = frame.tracking_hz;
          handsHz = *std::max_element(inputRates.begin(), inputRates.end());
          for (auto& hand : hands) {
            if (hand.id < 0) continue;
            auto [it, inserted] = inputIds[i].try_emplace(hand.id, nextHandId);
            if (inserted) ++nextHandId;
            hand.id = it->second;
          }
        }
        XrbHandFrame combined = frame;
        combined.hands = hands.data();
        combined.count = (uint32_t)hands.size();
        publishHands(combined, sourceId, publication);
        // The page frame that follows this pass draws this pose, so it starts only now, not at the pass's timing event.
        if (externalFrames) {
          pacer.passPublished(sourceId);
          if (pacer.following()) SetEvent(trackerWake.handle);
        }
      };
      source->hands = rawhands::beforeLive(rawObserver, sourceId, live);
      if (timeline) {
        auto next = std::make_shared<std::atomic<uint32_t>>(0);
        source->timedHands = rawhands::beforeLive(rawObserver, sourceId, [&, sourceId, live, next](const XrbHandFrame& frame, double now, uint32_t set) {
          uint32_t publication = 0;
          if (timeline->active()) {
            publication = ++(*next);
            const auto capture = frame.size >= sizeof(XrbHandFrame) && std::isfinite(frame.capture_time_ms) && frame.capture_time_ms >= 0 && frame.capture_time_ms <= now ? frame.capture_time_ms : 0;
            timeline->put({handtimeline::raw, sourceId, publication, set, (std::min)(frame.count, 255u), now, capture});
          }
          live(frame, now, publication);
        });
      }
      // A provider checks callback availability at startup, even if timing is enabled later.
      source->handTimingActive = [&] { return governor.enabled() || (timeline && timeline->active()); };
      source->handTiming = [&, sourceId](const XrbHandTimingV1& event) {
        if (governor.enabled() && event.kind == XRB_HAND_TIMING_INFERENCE && event.end_ms >= event.time_ms) {
          const double now = channel::hostTimeMs();
          governor.inference(sourceId, now, event.end_ms - event.time_ms);
          if (externalFrames) {
            pacer.passTimed(now, event.end_ms - event.time_ms, sourceId);
            if (pacer.following()) SetEvent(trackerWake.handle);
          }
        }
        if (timeline && timeline->active()) handtimeline::providerTiming(timeline->buffer(), sourceId, event);
      };
      source->inputStatus = [&, i, name, sourceId](int state, float hz, const std::string& text) {
        governor.running(sourceId, state == XRB_INPUT_RUNNING);
        int overall = XRB_INPUT_FAILED;
        {
          std::lock_guard<std::mutex> lock(inputMutex);
          inputStates[i] = state;
          inputRates[i] = hz;
          if (state != XRB_INPUT_RUNNING && state != XRB_INPUT_STARTING) inputCounts[i] = 0;
          int total = 0;
          for (int count : inputCounts) total += count;
          handCount = total;
          handsHz = *std::max_element(inputRates.begin(), inputRates.end());
          // Running input remains usable if another provider is missing or fails.
          for (int s : inputStates) {
            if (s == XRB_INPUT_RUNNING) { overall = XRB_INPUT_RUNNING; break; }
            if (s == XRB_INPUT_STARTING || s < 0) overall = XRB_INPUT_STARTING;
            else if (overall != XRB_INPUT_STARTING && s != XRB_INPUT_FAILED) overall = s;
          }
          handState = overall;
        }
        inputInUse.status(name, text);
        LOGI("[hands] %s: %s", name.c_str(), text.c_str());
        publishStatus(overall, handsHz.load(), name + ": " + text);
      };
      auto provider = std::make_unique<providers::Input>();
      if (!providers::createInput(name, catalog, configFor(name), source.get(), provider.get(), &err)) {
        source->inputStatus(XRB_INPUT_FAILED, 0.0f, err);
        continue;
      }
      inputSinks.push_back(std::move(source));
      inputs.push_back(std::move(provider));
      if (providers::startInput(*inputs.back(), *inputSinks.back()) && providers::hasPageFrameDone(*inputs.back()))
        turnInputs.push_back(inputs.back().get());
    }
    // Only running inputs that ask for the page frame signal cost the host a GPU query.
    if (!turnInputs.empty())
      presenter.setPageFrameDone([turnInputs](const XrbPageFrameDoneV1& event) {
        for (auto* in : turnInputs) in->api->page_frame_done(in->self, &event);
      });

    // ---- platform: the station runtime announces the app; stop/exit from the station ends it
    // cleanly (back to 2D). Without a station (local runs) the app simply runs standalone.
    if (!sel.platform.empty()) {
      if (!providers::createPlatform(sel.platform, catalog, configFor(sel.platform), &sink, &platform, &err))
        LOGI("[platform] %s - running standalone", err.c_str());
      else if (platform.api->start(platform.self) != 0)
        LOGI("[platform] %s: no station%s - running standalone", platform.name.c_str(),
             platform.error().empty() ? "" : (" (" + platform.error() + ")").c_str());
    }

    // ---- loop
    XrbEyes eyes{sizeof(XrbEyes)};
    // What the page gets in 2D on a stereo display: a viewer 0.6 m in front of the panel centre.
    const struct {
      float left[3], right[3];
    } nominalEyes{{-0.0315f, 0.0f, 0.6f}, {0.0315f, 0.0f, 0.6f}};
    long long frame = 0;
    CefBrowser* cappedBrowser = nullptr;
    int appliedFps = pageLimitFps;
    // Only the launching panel owns this pipe. Page clients cannot send governor or shortcut commands.
    std::wstring control;
    HANDLE governorPipe = statusOut && rawFlag(argc, argv, L"governor-control", &control) && control == L"stdin"
        ? GetStdHandle(STD_INPUT_HANDLE) : nullptr;
    if (governorPipe && GetFileType(governorPipe) != FILE_TYPE_PIPE) governorPipe = nullptr;
    std::string governorCommands;
    // A video of the page, started and stopped by the panel ("v<id>,<path>" and "x<id>"). The page tap hands frames to the
    // recorder on this thread; a recorder that cannot go on (the page changed size, the disk filled) ends the clip at the
    // next pass and the panel is told why.
    // The recorder never blocks this loop: start() hands the encoder search to a worker and poll() below reports the outcome;
    // a stop is requested and its result polled. A recorder whose worker has not finished is kept until exit, still owning its clip.
    std::unique_ptr<videorec::Recorder> videoRecorder;
    std::vector<std::unique_ptr<videorec::Recorder>> videoRetired;
    std::string videoId, videoLostReason;
    bool videoLost = false, videoStereo = false, videoOpening = false, videoStopping = false, videoAdmitted = false, videoPaired = false;
    videorec::Size videoSize;
    int videoBitrate = 0;
    const auto videoAnswer = [](const nlohmann::json& answer) { printf("@video %s\n", answer.dump().c_str()); fflush(stdout); };
    const auto videoStopped = [&](const videorec::Result& result, const std::string& why) {
      LOGI("[host] video %s: %llu frames, %llu dropped, %.0f ms", result.ok ? "saved" : "FAILED", static_cast<unsigned long long>(result.frames), static_cast<unsigned long long>(result.dropped), result.durationMs);
      videoAnswer({{"id", videoId}, {"event", "stopped"}, {"ok", result.ok}, {"frames", result.frames}, {"dropped", result.dropped}, {"durationMs", result.durationMs}, {"width", result.width}, {"height", result.height}, {"stereo", videoStereo}, {"pending", result.pending}, {"reason", result.ok ? why : (why.empty() ? result.reason : why)}});
      videoId.clear();
      videoLost = videoStopping = videoOpening = videoAdmitted = false;
    };
    // Ends the clip: a clip still being opened is cancelled, an open one is asked to close and answers from poll().
    const auto finishVideo = [&](const std::string& why) {
      presenter.setPageTap(nullptr);
      if (videoOpening) {
        videoRecorder->cancel();
        videoRetired.push_back(std::move(videoRecorder));
        videorec::Result none;
        none.reason = "The recording stopped before an encoder was ready.";
        none.pending = true;  // the cancelled worker still owns the file until the host exits or reaps it
        videoStopped(none, why);
      } else if (videoRecorder && !videoStopping) {
        videoRecorder->requestStop(channel::hostTimeMs());
        videoStopping = true;
        videoLostReason = why;
      }
    };
    bool firstFrameLogged = false;
    ULONGLONG lastPresentMs = 0, nextModeLogMs = 0, nextPageLogMs = 0, nextPaintLogMs = 1, paintLogAtMs = 0;
    long long paintedBefore = 0;
    const ULONGLONG startMs = GetTickCount64();
    ULONGLONG nextStatusMs = startMs + 1000;
    ULONGLONG nextSessionMs = startMs;  // core.session: once a second while a client watches it
    // View switch in progress: black is presented until the page painted at its new size and the
    // display had this long to change its mode (3D<->2D), as the clean exit gives it time too.
    constexpr ULONGLONG kViewSwitchBlackMs = 600;
    bool viewSwitching = false;
    ULONGLONG viewBlackUntilMs = 0;
    while (!quit) {
      if (args.exitAfter > 0 && GetTickCount64() - startMs > args.exitAfter * 1000) quit = true;
      if (!args.capture.empty() && GetTickCount64() - startMs > args.captureAfter * 1000) {
        LOGI("[host] capture %s: %s", narrow(args.capture).c_str(), presenter.savePagePng(args.capture) ? "saved" : "FAILED");
        const_cast<HostArgs&>(args).capture.clear();
      }
      // One pass per display frame slot, as Present(1) paced it before. With host-driven frames the loop also wakes for a
      // tracker pass end, starts the page frame it owes and goes back to waiting; only a frame slot presents.
      bool slot = true;
      if (presentOnPaint) {
        // Sleep until CEF has work or the swap chain takes another picture, whichever comes first; Present itself then returns at once.
        const double now = channel::hostTimeMs();
        double sleepMs = (std::min)(presentGate.waitMs(now), (std::max)(0.0, cefWake.dueMs.load() - now));
        if (presenter.pageFramesWaiting()) sleepMs = (std::min)(sleepMs, 1.0);
        // A signaled slot waits for its Present: waiting on it again would take a second one.
        const HANDLE handles[2] = {cefWake.handle, presenter.frameWaitable()};
        const DWORD count = presentGate.slotFree() ? 1 : 2;
        if (MsgWaitForMultipleObjects(count, handles, FALSE, DWORD(std::ceil(sleepMs)), QS_ALLINPUT) == WAIT_OBJECT_0 + 1 && count == 2)
          presentGate.slotOpened(channel::hostTimeMs());
        slot = false;  // decided below, once CEF has delivered what it had
      }
      const framepace::Limits paceLimits{governor.enabled() ? governor.fps() : pageLimitFps,
                                         governor.enabled() ? governor.tuning().floorFps : 30,
                                         governor.tuning().targetHz};
      if (HANDLE waitable = presentOnPaint ? nullptr : presenter.frameWaitable()) {
        const HANDLE handles[2] = {waitable, trackerWake.handle};
        double sleepMs = externalFrames ? pacer.waitMs(channel::hostTimeMs(), paceLimits) : 100;
        // A tracker waits for page_frame_done: read the copy's query every millisecond while a frame is in flight, so the signal
        // does not wait for the next display slot. The host's 1 ms timer resolution (set while it drives frames) makes this precise.
        if (presenter.pageFramesWaiting()) sleepMs = (std::min)(sleepMs, 1.0);
        const DWORD woke = MsgWaitForMultipleObjects(externalFrames ? 2 : 1, handles, FALSE, DWORD(std::ceil(sleepMs)), QS_ALLINPUT);
        // A window the display never takes frames from (hidden or minimized) must still keep presenting and polling.
        slot = woke == WAIT_OBJECT_0 || (woke == WAIT_TIMEOUT && GetTickCount64() - lastPresentMs > 100);
      }
      presenter.pumpMessages();
      cefWake.dueMs = (std::numeric_limits<double>::max)();  // before the work, so a request made during it stays
      CefDoMessageLoopWork();
      presenter.pollPageFrames();
      if (presentOnPaint) {
        presentGate.paints(presenter.sharedFrames() + presenter.softwareFrames());
        slot = presentGate.due(channel::hostTimeMs());
      }
      prerequisiteDialog.pump();
      // CreateBrowser is asynchronous. Do not consume the optional prompt until
      // the owning application browser exists; providers keep running meanwhile.
      if (client->browser() && prerequisiteLifecycle && prerequisiteLifecycle->takePrompt()) {
        const auto lifecycle = prerequisiteLifecycle;
        const auto theme = fileCfg.contains("theme") && fileCfg.at("theme").is_string() ? fileCfg.at("theme").get<std::string>() : "system";
        if (!prerequisiteDialog.open(presenter.hwnd(), dir, lifecycle->metadata(), theme,
            [lifecycle](prerequisite::Bytes input, auto progress, auto done) { lifecycle->install(std::move(input), std::move(progress), std::move(done)); },
            [lifecycle] { lifecycle->cancel(); }, [lifecycle] { lifecycle->hide(); })) lifecycle->hide();
      }
      if (client->closed()) break;
      if (iconRender) {
        // A few frames after iconReady() the icon frame is surely in the page texture.
        if (iconReadyAt != 0 && GetTickCount64() - iconReadyAt > 300 && presenter.hasFrame()) {
          if (!presenter.savePagePng(args.renderIcon, true)) throw std::runtime_error("cannot write icon " + narrow(args.renderIcon));
          LOGI("[host] icon %dx%d saved to %s", args.iconSize, args.iconSize, narrow(args.renderIcon).c_str());
          quit = true;
        } else if (GetTickCount64() - startMs > 30000) {
          throw std::runtime_error("icon render: the page did not call iconReady() within 30 s (does the app support ?app-icon?)");
        }
      }
      if (const int want = projectionRequest.exchange(-1); want >= 0 && (want == 1) != orthographic) {
        orthographic = want == 1;
        LOGI("[host] camera projection -> %s", orthographic ? "Orthographic" : "Perspective");
        publishProjection();
      }
      if (switchable) {
        if (const int want = viewRequest.exchange(-1); want >= 0 && (want == 1) != stereo) {
          // The display keeps running, only its 3D output stops or resumes. The page switches between side by side and mono at the same time (the SDK follows kView).
          stereo = want == 1;
          pageW = stereo ? eyeW * 2 : eyeW;
          LOGI("[host] view -> %s: page %dx%d", stereo ? "3D (side by side)" : "2D (mono)", pageW, pageH);
          display.api->set_stereo(display.self, stereo ? 1 : 0);
          client->resize(pageW, pageH);
          presenter.setPageSize(pageW, pageH);
          presenter.hideCursor = !sel.mouse || sceneCursor;
          presenter.leftHalf = dinfo.mono_left_half && !stereo;
          publishView();
          publishSystem();
          viewSwitching = true;
          viewBlackUntilMs = GetTickCount64() + kViewSwitchBlackMs;
        }
        if (viewSwitching && presenter.hasPage() && GetTickCount64() >= viewBlackUntilMs) {
          viewSwitching = false;
          LOGI("[host] view switch done: %s", stereo ? "3D" : "2D");
        }
      }
      // The governor only moves once the browser exists, so its cap, the log and the Session card are what CEF received.
      // A browser created later (a reload that replaces it) starts at the configured rate and is brought to the cap.
      if (client->browser()) {
        if (governorPipe) {
          DWORD available = 0, read = 0;
          char bytes[64];
          if (!PeekNamedPipe(governorPipe, nullptr, 0, nullptr, &available, nullptr)) governorPipe = nullptr;
          else if (available && ReadFile(governorPipe, bytes, (std::min)(available, DWORD(sizeof(bytes))), &read, nullptr) && read > 0) {
            governorCommands.append(bytes, read);
            // '0' and '1' switch the governor; "t<floor fps>,<target fps>,<step fps>\n" tunes it; "k<shortcut>\n" changes the
            // Debug overlay shortcut registered at launch; "c<id>,<path>\n" saves a screenshot. Anything else is skipped.
            for (bool applied = false;; applied = false) {
              if (governorCommands.empty()) break;
              const char command = governorCommands.front();
              if (command == '0' || command == '1') {
                governor.setEnabled(command == '1');
                governorCommands.erase(0, 1);
                applied = true;
              } else if (command == 't') {
                const size_t end = governorCommands.find('\n');
                if (end == std::string::npos) {
                  if (governorCommands.size() > 32) governorCommands.clear();
                  break;
                }
                int floorFps = 0, targetHz = 0, stepFps = 0;
                if (std::sscanf(governorCommands.substr(1, end - 1).c_str(), "%d,%d,%d", &floorFps, &targetHz, &stepFps) == 3) {
                  governor.setTuning({floorFps, targetHz, stepFps});
                  applied = true;
                }
                governorCommands.erase(0, end + 1);
              } else if (command == 'k') {
                const size_t end = governorCommands.find('\n');
                if (end == std::string::npos) {
                  if (governorCommands.size() > 96) governorCommands.clear();
                  break;
                }
                const std::string next = governorCommands.substr(1, end - 1);
                if (debugShortcut.key && debugShortcut.rebind(next)) {
                  LOGI("[host] debug overlay shortcut %s", debugShortcut.text.c_str());
                  nextStatusMs = GetTickCount64();
                }
                governorCommands.erase(0, end + 1);
              } else if (command == 'c') {
                // "c<id>,<utf-8 path>\n" saves the page as drawn to a PNG and answers "@screenshot {json}" on stdout. In 3D the
                // image holds both eyes side by side, the left eye in its left half.
                const size_t end = governorCommands.find('\n');
                if (end == std::string::npos) {
                  if (governorCommands.size() > 1100) governorCommands.clear();
                  break;
                }
                const std::string line = governorCommands.substr(1, end - 1);
                governorCommands.erase(0, end + 1);
                const size_t comma = line.find(',');
                bool plainId = comma != std::string::npos && comma > 0 && comma <= 32;
                for (size_t i = 0; plainId && i < comma; i++) plainId = std::isalnum(static_cast<unsigned char>(line[i])) != 0;
                if (plainId && comma + 1 < line.size()) {
                  const bool saved = presenter.savePagePng(widen(line.substr(comma + 1)));
                  LOGI("[host] screenshot %s", saved ? "saved" : "FAILED");
                  printf("@screenshot %s\n", nlohmann::json{{"id", line.substr(0, comma)}, {"ok", saved}, {"stereo", stereo}}.dump().c_str());
                  fflush(stdout);
                }
              } else if (command == 'v' || command == 'x') {
                // "v<id>,<utf-8 path>\n" starts a video of the page, "x<id>\n" ends it; both answer "@video {json}".
                const size_t end = governorCommands.find('\n');
                if (end == std::string::npos) {
                  if (governorCommands.size() > 1100) governorCommands.clear();
                  break;
                }
                const std::string line = governorCommands.substr(1, end - 1);
                governorCommands.erase(0, end + 1);
                const size_t comma = command == 'v' ? line.find(',') : line.size();
                bool plainId = comma != std::string::npos && comma > 0 && comma <= 32;
                for (size_t i = 0; plainId && i < comma; i++) plainId = std::isalnum(static_cast<unsigned char>(line[i])) != 0;
                if (!plainId) {
                  // A line that names no id gets no answer; the panel's own timeout ends the request.
                } else if (command == 'x') {
                  if (!videoId.empty() && videoId == line) finishVideo("");
                  else videoAnswer({{"id", line}, {"event", "stopped"}, {"ok", false}, {"pending", std::any_of(videoRetired.begin(), videoRetired.end(), [](const auto& r) { return !r->finished(); })}, {"reason", "No video with that id is recording."}});
                } else {
                  const std::string id = line.substr(0, comma);
                  std::string reason;
                  if (!videoId.empty()) reason = "A video is already recording.";
                  else if (std::any_of(videoRetired.begin(), videoRetired.end(), [](const auto& r) { return !r->finished(); })) reason = "The previous video is still being finished.";
                  else if (!presenter.hasFrame()) reason = "The app has not drawn a frame yet.";
                  else if (comma + 1 >= line.size()) reason = "The video path is missing.";
                  else if (!(videoRecorder = std::make_unique<videorec::Recorder>())->start(widen(line.substr(comma + 1)), presenter.device(), pageW, pageH, stereo, &reason)) videoRecorder.reset();
                  else {
                    videoId = id;
                    videoStereo = stereo;
                    videoLost = videoStopping = false;
                    videoOpening = true;
                  }
                  if (!reason.empty()) videoAnswer({{"id", id}, {"event", "started"}, {"ok", false}, {"reason", reason}});
                }
              } else {
                governorCommands.erase(0, 1);
              }
              if (applied) {
                LOGI("[host] frame governor %s, lowest %d fps, tracking target %d fps, step %d fps", governor.enabled() ? "on" : "off", governor.tuning().floorFps, governor.tuning().targetHz, governor.tuning().stepFps);
                nextStatusMs = nextSessionMs = GetTickCount64();
              }
            }
          }
        }
        if (videoRecorder) {
          videorec::Event event;
          while (videoRecorder && videoRecorder->poll(&event)) {
            if (event.kind == videorec::Event::Started && videoOpening) {
              videoAdmitted = true;
              videoSize = event.size;
              videoBitrate = event.bitrate;
              videoPaired = event.paired;
              // Installing the tap converts the page already drawn: the start is reported only once that real frame went through.
              presenter.setPageTap([&](ID3D11Device* device, ID3D11DeviceContext* context, ID3D11Texture2D* page, double timeMs) {
                std::string why;
                if (videoRecorder && videoRecorder->write({device, context, page, timeMs}, &why)) return true;
                videoLost = true;
                videoLostReason = why;
                return false;
              });
            } else if (event.kind == videorec::Event::Refused && videoOpening) {
              videoAnswer({{"id", videoId}, {"event", "started"}, {"ok", false}, {"reason", event.reason}});
              videoRetired.push_back(std::move(videoRecorder));
              videoId.clear();
              videoOpening = false;
              videoLost = videoAdmitted = false;
              videoLostReason.clear();
              presenter.setPageTap(nullptr);
            } else if (event.kind == videorec::Event::Stopped) {
              presenter.setPageTap(nullptr);
              videoStopped(event.result, videoLostReason);
              videoLostReason.clear();
              if (event.result.pending) videoRetired.push_back(std::move(videoRecorder)); else videoRecorder.reset();
            }
          }
          if (videoOpening && videoAdmitted && videoRecorder) {
            if (videoLost) {
              // The first real conversion failed: nothing was recorded, so this is a refusal and the writer leaves no file.
              videoAnswer({{"id", videoId}, {"event", "started"}, {"ok", false}, {"reason", videoLostReason.empty() ? "The page could not be converted for the video encoder." : videoLostReason}});
              videoRecorder->cancel();
              videoRetired.push_back(std::move(videoRecorder));
              videoId.clear();
              videoLost = videoOpening = videoAdmitted = false;
              videoLostReason.clear();
              presenter.setPageTap(nullptr);
            } else if (videoRecorder->proven()) {
              videoOpening = false;
              const videorec::Event mode = videoRecorder->mode();
              videoSize = mode.size;
              videoBitrate = mode.bitrate;
              videoPaired = mode.paired;
              videoAnswer({{"id", videoId}, {"event", "started"}, {"ok", true}, {"width", videoSize.width}, {"height", videoSize.height}, {"stereo", videoStereo}, {"bitrate", videoBitrate}, {"paired", videoPaired}});
            }
          }
          if (videoLost && videoRecorder && !videoStopping && !videoOpening) finishVideo(videoLostReason);
        }
        // A retired writer is released once its worker is done; no more than one may still be closing when the next recording starts.
        videoRetired.erase(std::remove_if(videoRetired.begin(), videoRetired.end(), [](const auto& r) { return r->finished(); }), videoRetired.end());
        framegov::Change change;
        const double tickAt = channel::hostTimeMs();
        const bool moved = governor.enabled() && governor.tick(tickAt, &change, framegov::Pacing{externalFrames && pacer.following(), externalFrames && pacer.holdsCuts()});
        if (externalFrames) pacer.setBaselines(governor.baselines());
        if (client->browser().get() != cappedBrowser) cappedBrowser = client->browser().get(), appliedFps = pageLimitFps;
        const int target = governor.enabled() ? governor.fps() : pageLimitFps;
        if (target != appliedFps) {
          // Host-driven frames ignore the browser's timer; the pacer reads the same cap from the governor.
          if (!externalFrames) client->browser()->GetHost()->SetWindowlessFrameRate(target);
          appliedFps = target;
        }
        if (moved) LOGI("[host] frame governor: page %s", change.text.c_str());
      }
      if (externalFrames && client->browser()) {
        const double now = channel::hostTimeMs();
        framepace::Limits dueLimits = paceLimits;
        dueLimits.cutTrial = governor.enabled() && governor.judging();
        if (pacer.due(now, governor.enabled(), dueLimits)) {
          presenter.markStartedFrame(pacer.lastFrameAfterHandPass());
          client->browser()->GetHost()->SendExternalBeginFrame();
        }
        framepace::Report report;
        if (pacer.report(now, 5000, &report) && (report.frames || report.passes))
          LOGI("[host] pacing (%s): page %.1f fps, tracking %.1f fps, pass %.1f ms", report.following ? "one frame per tracking pass" : "clock", report.pageFps, report.trackingHz, report.passMs);
      }
      if (slot) {
        display.api->poll_eyes(display.self, &eyes);
        {
          // Eye poses go out every displayed frame. A stereo display in its 2D view sends a fixed, stale pose.
          struct {
            float left[3], right[3];
            uint8_t stale, pad[3];
          } msg{};
          const bool live = stereo || !dinfo.can_stereo;
          memcpy(msg.left, live ? eyes.left : nominalEyes.left, sizeof(msg.left));
          memcpy(msg.right, live ? eyes.right : nominalEyes.right, sizeof(msg.right));
          msg.stale = live ? (uint8_t)(eyes.stale ? 1 : 0) : 1;
          chan.publish(channel::kEyes, &msg, sizeof(msg));
        }
        if (slot && GetTickCount64() >= nextPaintLogMs) {
          // What reached the screen, counted on the host's side: a page that sends no performance report still shows here.
          const long long painted = presenter.sharedFrames() + presenter.softwareFrames();
          const ULONGLONG at = GetTickCount64();
          if (paintLogAtMs && painted > paintedBefore) {
            const double fps = double(painted - paintedBefore) * 1000.0 / double(at - paintLogAtMs);
            const auto timing = presenter.displayTiming(externalFrames);
            if (timing.samples)
              LOGI("[host] page painted %.1f fps, tracking %.0f fps, copy to vblank %.1f ms", fps, handsHz.load(), double(timing.copyToVblankMs));
            else
              LOGI("[host] page painted %.1f fps, tracking %.0f fps", fps, handsHz.load());
          }
          paintedBefore = painted;
          paintLogAtMs = at;
          nextPaintLogMs = at + 5000;
        }
        if (slot && GetTickCount64() >= nextPageLogMs && lastPageFrameMs > 0) {
          nextPageLogMs = GetTickCount64() + 10000;
          double fps;
          {
            std::lock_guard<std::mutex> g(pageMutex);
            fps = pageReport.fps;
          }
          LOGI("[host] page %.1f fps, hands %.0f fps, %d channel client(s)", fps, handsHz.load(), chan.clientCount());
        }
        const ULONGLONG nowMs = GetTickCount64();
        const bool statusDue = statusOut && nowMs >= nextStatusMs;
        const bool sessionDue = nowMs >= nextSessionMs && chan.debugWatched("core.session");
        if (statusDue || sessionDue) {
          static const char* kStates[] = {"starting", "running", "needs-setup", "device-missing", "failed"};
          HostStatus st;
          st.uptimeS = (GetTickCount64() - startMs) / 1000.0;
          st.session = switchable;
          st.stereo = stereo;
          st.pageSeen = lastPageFrameMs > 0;
          {
            std::lock_guard<std::mutex> g(pageMutex);
            st.page = pageReport;
          }
          st.pageAgeMs = st.pageSeen ? channel::hostTimeMs() - lastPageFrameMs : 0;
          const int hs = handState;
          const bool handsOn = !sel.inputs.empty();
          st.handState = hs < 0 ? (handsOn ? "starting" : "off") : hs < 5 ? kStates[hs] : "failed";
          st.handsHz = handsOn ? handsHz.load() : 0;
          st.handCount = handCount;
          st.clients = chan.clientCount();
          st.pageFpsCap = appliedFps;
          st.governor = governor.enabled() ? governor.describe() : "off";
          st.inUse = inputInUse.values();
          if (governorPipe && client->browser()) {
            st.frameGovernor = governor.enabled();
            st.frameGovernorMinFps = governor.tuning().floorFps;
            st.frameGovernorTargetHz = governor.tuning().targetHz;
            st.frameGovernorStepFps = governor.tuning().stepFps;
            st.debugShortcut = debugShortcut.text;
            st.videoCapture = true;
          }
          if (statusDue) {
            nextStatusMs += 1000;
            printf("@status %s\n", statusJson(st).c_str());
            fflush(stdout);
          }
          if (sessionDue) {
            nextSessionMs = nowMs + 1000;
            chan.publishDebug(debugtopics::sessionData(st, channel::hostTimeMs(), sel.appVersion));
          }
        }
        if (presenter.hasFrame() && !firstFrameLogged) {
          firstFrameLogged = true;
          LOGI("[host] first page frame (%s)", presenter.sharedFrames() ? "GPU shared texture" : "software");
        }
        if (presentOnPaint && !presentGate.mayPresent()) {
          presentGate.passedWithoutPresent(channel::hostTimeMs());  // a Present without a slot signal would queue a picture
        } else {
          if (viewSwitching) presenter.presentBlack();
          else presenter.present();
          if (presentOnPaint) presentGate.presented(channel::hostTimeMs());
          lastPresentMs = GetTickCount64();
          const auto timing = presenter.displayTiming(externalFrames);
          chan.publish(channel::kDisplay, &timing, sizeof(timing));
          frame++;
        }
        if (presentOnPaint && GetTickCount64() >= nextModeLogMs) {
          nextModeLogMs = GetTickCount64() + 5000;
          LOGI("[host] presentation mode %s", presenter.presentationMode().c_str());
        }
      }
    }

    LOGI("[host] shutting down after %lld frames", frame);
    presenter.presentInterval = 1;  // the exit's black frames rely on Present blocking for the display's mode change
    // The display's own exit, with the window still up (e.g. stereo off -> black frames -> end of
    // its session -> time for the panel to switch back to 2D).
    for (uint32_t i = 0, n = display.api->begin_exit(display.self); i < n; i++) presenter.presentBlack();
    if (const uint32_t blackMs = display.api->end(display.self); blackMs > 0) {
      const ULONGLONG until = GetTickCount64() + blackMs;
      while (GetTickCount64() < until) {
        presenter.pumpMessages();
        CefDoMessageLoopWork();
        presenter.presentBlack();
      }
    }
    presenter.setPageFrameDone(nullptr);  // no page_frame_done after stop()
    for (auto& input : inputs) if (*input) input->api->stop(input->self);  // releases every input device
    inputsStopped = true;
    if (platform) platform.api->stop(platform.self);
    if (!videoId.empty()) {
      if (videoOpening || !videoRecorder) finishVideo("");
      else {
        presenter.setPageTap(nullptr);
        videoStopped(videoRecorder->stop(channel::hostTimeMs()), "");  // a normal stop that finalized is a saved clip; bounded: a worker that overruns keeps its clip
      }
    }
    // One shared deadline for every writer still closing, then each is left to the process ending.
    for (auto& retired : videoRetired) retired->cancel();
    for (const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(5); std::chrono::steady_clock::now() < until && std::any_of(videoRetired.begin(), videoRetired.end(), [](const auto& r) { return !r->finished(); });) std::this_thread::sleep_for(std::chrono::milliseconds(20));
    for (auto& retired : videoRetired) retired->abandon();
    videoRetired.clear();
    recorder.close();
    machineTopic.stop();
    chan.stop();
    prerequisiteDialog.close();
    if (prerequisiteLifecycle) prerequisiteLifecycle->stop();
    client->close();
    for (int i = 0; i < 300 && !client->closed(); i++) {
      CefDoMessageLoopWork();
      Sleep(10);
    }
    // CefShutdown still pumps window messages: a mouse move must not reach the released client.
    presenter.onMouse = nullptr;
    presenter.onIme = nullptr;
    presenter.onFocus = nullptr;
    presenter.onCaptureLost = nullptr;
    presenter.onKey = nullptr;
    presenter.onResize = nullptr;
    presenter.onQuit = nullptr;
    client->deliveredInput.reset();
    client->meshPage.reset();  // drain page-owned work before CEF shutdown
    client = nullptr;
    // The full-client native child installs observers on its parent HWND. Retire
    // that native parent before CEF tears down its window-observer infrastructure.
    presenter.closeWindow();
    cefApp = nullptr;
    CefShutdown();
  } catch (const std::exception& e) {
    prerequisiteDialog.close();
    if (prerequisiteLifecycle) prerequisiteLifecycle->stop();
    machineTopic.stop();
    LOGI("[host] ERROR %s", e.what());
    exitCode = 1;
  }
  // Providers end here on every path (an error included): devices released, the display's session ended.
  if (!inputsStopped) for (auto& input : inputs) if (*input) input->api->stop(input->self);
  inputs.clear();
  inputSinks.clear();
  rawObserver.finish();
  timeline.reset();  // Final drain after provider and presenter shutdown, before TerminateProcess.
  platform.reset();
  display.reset();
  if (!packagedMesh.stop()) { LOGI("[mesh] cleanup not verified"); exitCode = 1; }
  LOGI("[host] exit %d", exitCode);
  logx::close();
  LocalFree(argv);
  // Everything that matters is released above (display session ended, devices stopped,
  // CEF shut down). Skip DLL unload at process exit: GPU runtime teardown inside a
  // plugin (a GPU runtime, for one) can block the process from ending, which would keep the station waiting.
  TerminateProcess(GetCurrentProcess(), (UINT)exitCode);
  return exitCode;
}
