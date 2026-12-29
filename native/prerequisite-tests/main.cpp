#include <winsock2.h>
#include "prerequisite_runtime.h"
#include "prerequisite_lifecycle.h"
#include "prerequisite_picker.h"
#include "verified_runtime.h"
#include <exception>
#include <iostream>
#include <fstream>
#include <string_view>
#include <thread>
#include <tlhelp32.h>
#include <userenv.h>
#include <winioctl.h>
using namespace prerequisite;
namespace fs = std::filesystem;
static void require(bool b, const char* what) {
  if (!b) throw std::runtime_error(what);
}
static void junction(const fs::path& link, const fs::path& target) {
  fs::create_directory(link);
  Handle h(CreateFileW(link.c_str(), GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
                       FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS, nullptr));
  require(bool(h), "junction handle");
  auto display = fs::absolute(target).make_preferred().wstring(), sub = L"\\??\\" + display;
  struct Buffer {
    DWORD tag;
    USHORT size, reserved, subOffset, subSize, printOffset, printSize;
    wchar_t paths[32768];
  } data{};
  data.tag = IO_REPARSE_TAG_MOUNT_POINT;
  data.subSize = USHORT(sub.size() * 2);
  data.printOffset = USHORT((sub.size() + 1) * 2);
  data.printSize = USHORT(display.size() * 2);
  data.size = USHORT(8 + (sub.size() + display.size() + 2) * 2);
  memcpy(data.paths, sub.c_str(), (sub.size() + 1) * 2);
  memcpy(reinterpret_cast<char*>(data.paths) + data.printOffset, display.c_str(), (display.size() + 1) * 2);
  DWORD written = 0;
  require(DeviceIoControl(h.value, FSCTL_SET_REPARSE_POINT, &data, data.size + 8, nullptr, 0, &written,
                          nullptr) != FALSE,
          "junction create");
}
static Json declared() {
  return {{"version", 1},
          {"id", "surface-data"},
          {"store",
           {{"knownFolder", "localAppData"},
            {"child", "SurfaceData"},
            {"schema", "surface-store"},
            {"version", 1},
            {"compatibility", "cpu-one"}}},
          {"texts",
           {{"title", "Install prerequisites"},
            {"status", "Choose a local archive. It stays on this computer."},
            {"fileLabel", "Surface archive"},
            {"chooseLabel", "Choose file..."}}},
          {"accept", {".zip"}},
          {"check",
           {{"version", 1},
            {"program", "fixture.exe"},
            {"cwd", "."},
            {"args", Json::array({"normal", {{"capability", "user-store"}}})}}},
          {"install",
           {{"version", 1},
            {"program", "fixture.exe"},
            {"cwd", "."},
            {"args", Json::array({"normal",
                                  {{"capability", "input-file"}},
                                  {{"capability", "user-store"}},
                                  {{"capability", "scratch"}}})}}},
          {"limits",
           {{"archiveBytes", 268435456},
            {"memoryBytes", 134217728},
            {"scratchBytes", 805306368},
            {"storeBytes", 134217728},
            {"checkMs", 30000},
            {"installMs", 120000}}}};
}
int wmain(int argc, wchar_t** argv) {
  try {
    if (argc == 3 && std::wstring(argv[1]) == L"--help-contract") {
      auto cases = Json::parse(readFile(argv[2], 1048576));
      require(cases.is_array() && cases.size() <= 4096, "bounded help corpus");
      Json results = Json::array();
      for (const auto& test : cases) {
        auto value = declared();
        if (!test.value("absent", false)) value["helpLink"] = test.at("value");
        try {
          auto parsed = declaration(value);
          if (test.value("absent", false)) {
            require(parsed == value, "declaration without help is unchanged");
          }
          results.push_back({{"accepted", true}, {"helpLink", parsed.value("helpLink", Json())}});
        } catch (const std::exception&) {
          results.push_back({{"accepted", false}});
        }
      }
      std::cout << results.dump() << std::endl;
      return 0;
    }
    if (argc == 4 && std::wstring(argv[1]) == L"--store") {
      auto package = fs::path(argv[2]) / L"package";
      auto b = readFile(package / L"fixture.exe", 128 * 1024 * 1024);
      Json manifest{{"prerequisite", declared()},
                    {"files", Json::array({{{"file", "fixture.exe"}, {"sha256", hash(b)}}})}};
      Store store(package, manifest);
      store.testParent = fs::path(argv[2]) / L"user";
      std::string stage = utf8(argv[3]);
      if (stage != "install")
        store.killPoint = [&](const char* label) {
          if (stage == label) ExitProcess(0);
        };
      std::atomic<bool> no = false;
      return store.install(Bytes{1}, no).at("state") == "available" ? 0 : 8;
    }
    if (argc == 3 && std::wstring(argv[1]) == L"--owner-death") {
      Operation value;
      value.packageRoot = fs::path(argv[2]) / L"package";
      auto b = readFile(value.packageRoot / L"fixture.exe", 128 * 1024 * 1024);
      value.packageInventory = Json::array({{{"file", "fixture.exe"}, {"sha256", hash(b)}}});
      value.declaration = declared();
      value.declaration["check"]["args"][0] = "hang";
      value.scratch = fs::path(argv[2]) / L"dead";
      std::thread killer([] {
        Sleep(1500);
        ExitProcess(0);
      });
      std::atomic<bool> no = false;
      run(value, no);
      killer.join();
      return 8;
    }
    require(argc == 2, "supply a task-owned output folder");
    fs::path parent = argv[1];
    fs::create_directories(parent);
    auto root = parent / wide(randomId().substr(0, 16));
    fs::create_directory(root);
    struct Cleanup {
      fs::path p;
      ~Cleanup() {
        std::error_code e;
        fs::remove_all(p, e);
      }
    } cleanup{root};
    wchar_t executable[32768];
    GetModuleFileNameW(nullptr, executable, 32768);
    auto worker = fs::path(executable).parent_path() / L"prerequisite-fixture.exe";
    fs::create_directory(root / L"package");
    auto tool = readFile(worker, 128 * 1024 * 1024);
    writeFile(root / L"package/fixture.exe", tool);
    Operation op;
    op.packageRoot = root / L"package";
    op.declaration = declared();
    op.packageInventory = Json::array({{{"file", "fixture.exe"}, {"sha256", hash(tool)}}});
    std::atomic<bool> cancel = false;
    const std::atomic<bool> recoverWithoutCancel = false;
    auto runnerUser = root / L"runner-user";
    fs::create_directory(runnerUser);
    Store recovery(op.packageRoot, {{"prerequisite", op.declaration}, {"files", op.packageInventory}});
    recovery.testParent = runnerUser;
    require(recovery.check(recoverWithoutCancel).at("state") == "missing", "isolated runner store starts empty");
    const auto transactionEntry = fs::directory_iterator(runnerUser);
    require(transactionEntry != fs::directory_iterator(), "runner recovery has a transaction directory");
    const auto runnerTransaction = transactionEntry->path();
    const auto runnerJournal = runnerTransaction / L"operation.json";
    auto perform = [&](Operation value, std::exception_ptr* refusal = nullptr, bool cancelWhileOpen = false) {
      // Direct runner probes need the same ownership record as Store::transact: Windows can defer scratch deletion.
      const auto work = "work-" + randomId().substr(0, 16);
      value.scratch = runnerTransaction / wide(work);
      auto record = Json{{"version", 1}, {"work", work}}.dump();
      writeFile(runnerJournal, Bytes(record.begin(), record.end()));
      Handle reader;
      const auto profileMarker = value.scratch / L"sandbox-profile";
      Result result;
      std::exception_ptr failure;
      try {
        result = run(value, cancel, [&](const Json&) {
          if (!cancelWhileOpen || cancel) return;
          // A metadata-only handle does not impose a Windows delete-sharing check.
          reader.reset(CreateFileW(profileMarker.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr,
                                   OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr));
          cancel = true;
        });
      } catch (...) {
        failure = std::current_exception();
      }
      if (cancelWhileOpen) {
        require(bool(reader), "cancellation probe opened the profile marker for reading");
        require(fs::exists(profileMarker), "cancelled worker leaves scratch while a reader denies deletion");
        reader.reset();
        cancel = false;
      }
      const auto recovered = recovery.check(recoverWithoutCancel);
      if (recovered.at("state") != "missing")
        std::cerr << "runner scratch recovery: " << recovered.dump() << std::endl;
      require(recovered.at("state") == "missing" && !fs::exists(value.scratch) && !fs::exists(runnerJournal),
              "owned operation scratch and journal cleaned by the next check");
      if (refusal) *refusal = failure;
      else if (failure) std::rethrow_exception(failure);
      return result;
    };
    int count = 0;
    const auto legacy = declared();
    const auto beforeIcu = GetModuleHandleW(L"icu.dll");
    require(declaration(legacy) == legacy && GetModuleHandleW(L"icu.dll") == beforeIcu,
            "no-help declaration is unchanged and does not load help-specific IDNA support");
    ++count;
    auto rejects = [&](Operation value, const char* what, const char* code = nullptr, bool cancelWhileOpen = false) {
      std::exception_ptr refusal;
      perform(value, &refusal, cancelWhileOpen);
      require(bool(refusal), what);
      try {
        std::rethrow_exception(refusal);
      } catch (const std::exception& e) {
        if (code) require(std::string_view(e.what()) == code, what);
      }
      ++count;
    };
    {
      std::wstring expected = L"ZIP archive (*.zip)";
      expected.push_back(0); expected += L"*.zip"; expected.append(2, 0);
      require(picker::filter(Json::array({".zip"})) == expected, "plugin ZIP filter has a descriptive matching-only entry");
      ++count;
      expected = L"ZIP, DAT files (*.zip;*.dat)";
      expected.push_back(0); expected += L"*.zip;*.dat"; expected.append(2, 0);
      require(picker::filter(Json::array({".zip", ".dat"})) == expected,
              "all declared extensions, and no unrestricted files, enter the native filter");
      ++count;
      const auto downloads = fs::absolute(root / L"picker-downloads"), documents = fs::absolute(root / L"picker-documents");
      fs::create_directory(downloads); fs::create_directory(documents);
      int calls = 0;
      require(picker::folder([&](bool first) { ++calls; return first ? downloads : documents; }) == downloads && calls == 1,
              "available Downloads is the initial folder without consulting Documents");
      ++count;
      calls = 0;
      require(picker::folder([&](bool first) { ++calls; return first ? downloads / L"missing" : documents; }) == documents && calls == 2,
              "unavailable Downloads falls back only to Documents");
      ++count;
      writeFile(downloads / L"not-a-folder", Bytes{1});
      require(picker::folder([&](bool first) { return first ? downloads / L"not-a-folder" : documents; }) == documents,
              "a non-directory Downloads candidate cannot become the default");
      ++count;
      bool refused = false;
      try { picker::folder([&](bool first) { return (first ? downloads : documents) / L"missing"; }); }
      catch (const Error& e) { refused = std::string(e.what()) == "permission"; }
      require(refused, "missing user folders never fall back to the installation, cwd or scratch");
      ++count;
      fs::remove_all(downloads); fs::remove_all(documents);
    }
    auto invalid = op;
    invalid.declaration["unknown"] = true;
    rejects(invalid, "unknown declaration");
    invalid = op;
    invalid.declaration["check"]["program"] = "../fixture.exe";
    rejects(invalid, "unsafe tool");
    invalid = op;
    invalid.packageInventory[0]["sha256"] = std::string(64, '0');
    rejects(invalid, "changed tool");
    invalid = op;
    invalid.declaration["check"]["args"][0] = "path/to/tool";
    rejects(invalid, "non-scalar literal");
    invalid = op;
    invalid.declaration["version"] = 2;
    rejects(invalid, "unsupported version");
    invalid = op;
    invalid.declaration["texts"]["title"] = "C:/Users/author";
    rejects(invalid, "author paths are not dialog text");
    invalid = op;
    invalid.declaration["texts"]["title"] = "   ";
    rejects(invalid, "blank dialog text");
    std::cout << "starting real restricted process checks" << std::endl;
    auto missing = perform(op);
    require(missing.terminal["state"] == "missing", "missing store");
    ++count;
    auto valid = op;
    valid.store["surface.dat"] = Bytes{'s', 'u', 'r', 'f', 'a', 'c', 'e', '-', 'v', '1'};
    require(perform(valid).terminal["state"] == "available", "valid snapshot");
    ++count;
    valid.store["surface.dat"][0] = 'x';
    require(perform(valid).terminal["state"] == "invalid", "domain rejection");
    ++count;
    auto install = op;
    install.install = true;
    auto candidate = perform(install);
    require(candidate.terminal["state"] == "candidate" && candidate.candidate.count("surface.dat"),
            "candidate broker");
    ++count;
    for (auto mode : {"foreign", "eof", "duplicate", "flood", "memory", "oversized"}) {
      auto test = op;
      test.declaration["check"]["args"][0] = mode;
      test.declaration["limits"]["checkMs"] = 3000;
      rejects(test, mode);
    }
    for (auto mode : {"traversal", "replay", "disk", "collision", "ancestor"}) {
      auto test = install;
      test.declaration["install"]["args"][0] = mode;
      test.declaration["limits"]["storeBytes"] = 32;
      rejects(test, mode);
    }
    auto tooLarge = install;
    tooLarge.declaration["limits"]["archiveBytes"] = 1;
    tooLarge.input = Bytes{1, 2};
    rejects(tooLarge, "oversized archive");
    auto mitigated = op;
    mitigated.declaration["check"]["args"][0] = "mitigations";
    require(perform(mitigated).terminal["state"] == "failed",
            "data-only worker cannot create Win32 GUI prompts");
    ++count;
    std::cout << "descendant probe" << std::endl;
    auto spawn = op;
    spawn.declaration["check"]["args"][0] = "descendant";
    require(perform(spawn).terminal["state"] == "failed", "descendant denied");
    ++count;
    std::cout << "handle probe" << std::endl;
    SECURITY_ATTRIBUTES inherited{sizeof(inherited), nullptr, TRUE};
    Handle secret(CreateEventW(&inherited, TRUE, FALSE, nullptr));
    auto handles = op;
    handles.declaration["check"]["args"] =
        Json::array({"handles",
                     std::to_string(reinterpret_cast<uintptr_t>(secret.value)),
                     {{"capability", "user-store"}}});
    require(perform(handles).terminal["state"] == "failed", "unapproved handle denied");
    ++count;
    writeFile(root / L"private-sentinel", Bytes{1, 2, 3});
    auto ambient = install;
    ambient.declaration["install"]["args"][0] = "ambient";
    const auto outside = utf8((root / L"private-sentinel").wstring());
    ambient.input = Bytes(outside.begin(), outside.end());
    require(perform(ambient).terminal["state"] == "failed", "ambient current-user file is not a capability");
    fs::remove(root / L"private-sentinel");
    ++count;
    auto escaped = op;
    escaped.declaration["check"]["args"][0] = "escape";
    require(perform(escaped).terminal["state"] == "failed", "filesystem and registry containment");
    ++count;
    WSADATA sockets{};
    require(!WSAStartup(MAKEWORD(2, 2), &sockets), "socket setup");
    SOCKET server = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    require(!bind(server, reinterpret_cast<sockaddr*>(&address), sizeof(address)) && !listen(server, 1),
            "listener");
    int addressBytes = sizeof(address);
    getsockname(server, reinterpret_cast<sockaddr*>(&address), &addressBytes);
    auto network = op;
    network.declaration["check"]["args"] =
        Json::array({"network", std::to_string(ntohs(address.sin_port)), {{"capability", "user-store"}}});
    auto networkResult = perform(network);
    closesocket(server);
    WSACleanup();
    require(networkResult.terminal["state"] == "failed", "OS network denial");
    ++count;
    auto timeout = op;
    timeout.declaration["check"]["args"][0] = "hang";
    timeout.declaration["limits"]["checkMs"] = 100;
    rejects(timeout, "wall deadline", "limit");
    auto cancelled = op;
    cancelled.declaration["check"]["args"][0] = "hang";
    rejects(cancelled, "cancellation after worker progress", "interrupted", true);
    std::cout << "wall deadline and cancellation cleaned owned scratch; the next check recovered the held directory"
              << std::endl;
    std::wstring deathCommand =
        L"\"" + std::wstring(executable) + L"\" --owner-death \"" + root.wstring() + L"\"";
    STARTUPINFOW start{};
    start.cb = sizeof(start);
    PROCESS_INFORMATION death{};
    require(CreateProcessW(executable, deathCommand.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW,
                           nullptr, nullptr, &start, &death) != FALSE,
            "owner death launch");
    Handle deadProcess(death.hProcess), deadThread(death.hThread);
    require(WaitForSingleObject(deadProcess.value, 10000) == WAIT_OBJECT_0, "owner death bounded");
    Sleep(200);
    Handle processes(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    PROCESSENTRY32W entry{};
    entry.dwSize = sizeof(entry);
    if (Process32FirstW(processes.value, &entry)) do {
        if (std::wstring(entry.szExeFile) != L"fixture.exe") continue;
        Handle child(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, entry.th32ProcessID));
        wchar_t path[32768];
        DWORD size = 32768;
        if (child && QueryFullProcessImageNameW(child.value, 0, path, &size))
          require(std::wstring(path).find((root / L"dead").make_preferred().wstring()) == std::wstring::npos,
                  "job killed on owner death");
      } while (Process32NextW(processes.value, &entry));
    auto profile = readFile(root / L"dead/sandbox-profile", 128);
    std::string profileName(profile.begin(), profile.end());
    require(profileName.rfind("LocalOperation", 0) == 0 && profileName.size() == 46, "owned profile marker");
    require(SUCCEEDED(DeleteAppContainerProfile(wide(profileName).c_str())), "dead profile cleanup");
    fs::remove_all(root / L"dead");
    ++count;
    auto user = root / L"user";
    fs::create_directory(user);
    Json manifest{{"prerequisite", declared()}, {"files", op.packageInventory}};
    Store store(op.packageRoot, manifest);
    store.testParent = user;
    require(store.check(cancel).at("state") == "missing", "native missing user store");
    ++count;
    require(store.install(Bytes{1}, cancel).at("state") == "available", "native store install");
    ++count;
    require(store.check(cancel).at("state") == "available", "second app reuse");
    ++count;
    auto live = user / L"SurfaceData";
    auto good = readFile(live / L"surface.dat", 32);
    fs::remove(live / L"surface.dat");
    writeFile(live / L"surface.dat", Bytes{1});
    require(store.check(cancel).at("state") == "invalid", "tampered store");
    ++count;
    auto child = [&](const std::wstring& stage) {
      std::wstring command =
          L"\"" + std::wstring(executable) + L"\" --store \"" + root.wstring() + L"\" " + stage;
      STARTUPINFOW si{};
      si.cb = sizeof(si);
      PROCESS_INFORMATION pi{};
      require(CreateProcessW(executable, command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr,
                             nullptr, &si, &pi) != FALSE,
              "store child launch");
      CloseHandle(pi.hThread);
      return Handle(pi.hProcess);
    };
    for (const auto& stage : {L"before-candidate", L"candidate-written", L"before-complete", L"completed",
                              L"before-retire-record", L"before-retire", L"retired", L"before-promote",
                              L"promoted", L"before-owned-record", L"before-cleanup", L"cleaned"}) {
      fs::remove(live / L"surface.dat");
      writeFile(live / L"surface.dat", Bytes{1});
      auto proc = child(stage);
      require(WaitForSingleObject(proc.value, 20000) == WAIT_OBJECT_0, "crash point bounded");
      auto state = store.check(cancel);
      if (std::wstring(stage) != L"candidate-written" && std::wstring(stage) != L"before-candidate" &&
          std::wstring(stage) != L"before-complete")
        require(state.at("state") == "available",
                "complete new generation recovered despite invalid retired data");
      require(store.install(Bytes{1}, cancel).at("state") == "available", "fresh repair after crash");
      ++count;
    }
    fs::remove(live / L"surface.dat");
    writeFile(live / L"surface.dat", Bytes{1});
    auto first = child(L"install"), second = child(L"install");
    require(WaitForSingleObject(first.value, 20000) == WAIT_OBJECT_0 &&
                WaitForSingleObject(second.value, 20000) == WAIT_OBJECT_0,
            "concurrent installers bounded");
    DWORD one = 1, two = 1;
    GetExitCodeProcess(first.value, &one);
    GetExitCodeProcess(second.value, &two);
    require(one == 0 && two == 0 && store.check(cancel).at("state") == "available",
            "concurrent apps serialize and recheck");
    ++count;
    // Exact snapshot, extra-file and hardlink rejection; unknown retired user
    // entries are retained outside the live store rather than silently deleted.
    fs::path transaction;
    for (const auto& entry : fs::directory_iterator(user))
      if (entry.path().filename().wstring().rfind(L".prerequisite-", 0) == 0) transaction = entry.path();
    fs::rename(live, transaction / L"previous");
    fs::create_directory(transaction / L"next");
    writeFile(transaction / L"next/surface.dat", Bytes{1});
    require(store.check(cancel).at("state") == "available", "valid previous restored when next incomplete");
    ++count;
    auto snapshot = capture(live, 128, cancel);
    fs::remove(live / L"surface.dat");
    writeFile(live / L"surface.dat", Bytes{1});
    require(snapshot.at("surface.dat") == good, "snapshot remains immutable after replacement");
    ++count;
    writeFile(live / L"extra.dat", Bytes{2});
    require(store.check(cancel).at("state") == "invalid", "exact extra-file rejection");
    require(store.install(Bytes{1}, cancel).at("state") == "available",
            "repair preserves unknown retired files");
    bool retained = false;
    for (const auto& entry : fs::directory_iterator(user))
      if (entry.path().filename().wstring().rfind(L".prerequisite-", 0) == 0)
        for (const auto& child : fs::directory_iterator(entry.path()))
          if (child.path().filename().wstring().rfind(L"retained-", 0) == 0 &&
              fs::exists(child.path() / L"extra.dat"))
            retained = true;
    require(retained, "unknown user file retained");
    ++count;
    require(
        CreateHardLinkW((user / L"linked.dat").c_str(), (live / L"surface.dat").c_str(), nullptr) != FALSE,
        "hardlink fixture");
    require(store.check(cancel).at("state") == "invalid", "hardlink rejected");
    fs::remove(user / L"linked.dat");
    ++count;
    auto incompatible = manifest;
    incompatible["prerequisite"]["store"]["compatibility"] = "other-cpu";
    Store other(op.packageRoot, incompatible);
    other.testParent = user;
    require(other.check(cancel).at("code") == "compatibility", "conflicting store claims refuse");
    ++count;
    auto alias = root / L"linked-user";
    junction(alias, user);
    Store linked(op.packageRoot, manifest);
    linked.testParent = alias;
    require(linked.check(cancel).at("state") == "failed", "reparse ancestor refused");
    require(RemoveDirectoryW(alias.c_str()) != FALSE, "junction cleanup");
    ++count;
    Store absent(op.packageRoot, manifest);
    absent.testParent = root / L"absent";
    require(absent.check(cancel).at("state") == "failed", "no folder fallback");
    ++count;
    {
      // An archived mesh install holds only mesh.json and the archive: the runtime files are in the verified copy.
      auto archived = root / L"archived-install";
      fs::create_directories(archived);
      writeFile(archived / L"mesh.json", Bytes{'{', '}'});
      writeFile(archived / L"runtime.zip", Bytes{'P', 'K'});
      Store install(archived, manifest);
      install.testParent = user;
      require(install.check(cancel).at("state") == "failed", "archive install has no runtime files to read");
      auto runtime = std::make_shared<VerifiedRuntime>();
      const auto fromCopy = [runtime](const std::atomic<bool>& stop) {
        const auto verified = runtime->wait(stop);
        if (!verified) throw Error(stop ? "interrupted" : "integrity");
        return *verified;
      };
      Store copy(archived, manifest, fromCopy);
      copy.testParent = user;
      Json waited;
      std::thread checking([&] { waited = copy.check(cancel); });
      Sleep(200);
      runtime->publish(op.packageRoot);
      checking.join();
      require(waited.at("state") == "available", "archive install checks the verified copy once published");
      require(copy.check(cancel).at("state") == "available", "verified copy reused");
      auto refused = std::make_shared<VerifiedRuntime>();
      Store unverified(archived, manifest, [refused](const std::atomic<bool>& stop) {
        const auto verified = refused->wait(stop);
        if (!verified) throw Error(stop ? "interrupted" : "integrity");
        return *verified;
      });
      unverified.testParent = user;
      std::thread failing([&] { waited = unverified.check(cancel); });
      Sleep(200);
      refused->fail();
      failing.join();
      require(waited.at("state") == "failed" && waited.at("code") == "integrity", "unverified archive runtime fails");
      std::atomic<bool> stopWaiting = false;
      auto pending = std::make_shared<VerifiedRuntime>();
      Store waiting(archived, manifest, [pending](const std::atomic<bool>& stop) {
        const auto verified = pending->wait(stop);
        if (!verified) throw Error(stop ? "interrupted" : "integrity");
        return *verified;
      });
      waiting.testParent = user;
      std::thread cancelling([&] { waited = waiting.check(stopWaiting); });
      Sleep(200);
      stopWaiting = true;
      cancelling.join();
      require(waited.at("state") == "cancelled", "waiting for the verified copy is cancellable");
      // The Lifecycle of an archived mesh: its first check waits while a stopped run publishes nothing; the next run
      // publishes its copy, and the mesh's snapshot then returns instead of waiting for an install.
      auto later = std::make_shared<VerifiedRuntime>();
      auto laterStore = std::make_shared<Store>(archived, manifest, [later](const std::atomic<bool>& stop) {
        const auto verified = later->wait(stop);
        if (!verified) throw Error(stop ? "interrupted" : "integrity");
        return *verified;
      });
      laterStore->testParent = user;
      Lifecycle archivedLifecycle(declared(), [laterStore](const std::atomic<bool>& stop) { return laterStore->check(stop); },
        [laterStore](const Bytes& input, const std::atomic<bool>& stop, const std::function<void(const Json&)>& progress) { return laterStore->install(input, stop, progress); });
      archivedLifecycle.start();
      Sleep(300);
      require(!archivedLifecycle.state().at("available") && archivedLifecycle.state().at("busy"), "first check waits for a verified copy");
      std::atomic<bool> meshRunning = true;
      Json snapshot;
      std::atomic<bool> snapped = false;
      std::thread snapshotting([&] { snapshot = archivedLifecycle.awaitSnapshot(meshRunning); snapped = true; });
      Sleep(200);
      later->publish(op.packageRoot);
      for (int i = 0; i < 400 && !snapped; ++i) Sleep(25);
      meshRunning = false;
      snapshotting.join();
      require(snapshot.is_object() && snapshot.contains("inventorySha256"), "snapshot returns once a later run publishes the copy");
      archivedLifecycle.stop();
      fs::remove_all(archived);
      ++count;
    }
    std::atomic<bool> stopHolder = false, stopWaiter = false;
    auto slowManifest = manifest;
    slowManifest["prerequisite"]["check"]["args"][0] = "hang";
    Store slow(op.packageRoot, slowManifest);
    slow.testParent = user;
    std::thread holder([&] { slow.check(stopHolder); });
    Sleep(500);
    Json waited;
    std::thread waiter([&] { waited = store.check(stopWaiter); });
    Sleep(100);
    stopWaiter = true;
    waiter.join();
    stopHolder = true;
    holder.join();
    require(waited.at("state") == "cancelled", "background lock wait cancellation");
    ++count;
    for (bool partial : {false, true}) {
      auto fresh = root / (partial ? L"partial-claim" : L"empty-claim");
      fs::create_directory(fresh);
      const std::string childName = "surfacedata";
      auto reserved =
          fresh / wide(".prerequisite-" + hash(Bytes(childName.begin(), childName.end())).substr(0, 24));
      fs::create_directory(reserved);
      if (partial) writeFile(reserved / L"claim.json.pending", Bytes{'{'});
      Store recovered(op.packageRoot, manifest);
      recovered.testParent = fresh;
      require(recovered.check(cancel).at("state") == "missing",
              "initial claim creation/write crash recovers without manual deletion");
      ++count;
    }
    writeFile(transaction / L"operation.json.pending", Bytes{'{'});
    require(store.check(cancel).at("state") == "available",
            "partial operation journal precedes any work creation");
    ++count;
    fs::remove(live / L"surface.dat");
    writeFile(live / L"surface.dat", Bytes{1});
    fs::create_directory(transaction / L"next");
    writeFile(transaction / L"next/surface.dat", good);
    writeFile(transaction / L"complete.json.pending", Bytes{'{'});
    require(store.check(cancel).at("state") == "available",
            "valid completed next recovers with interrupted metadata flush");
    ++count;
    auto abandoned = "work-" + randomId().substr(0, 16);
    fs::create_directories(transaction / wide(abandoned) / L"tools");
    writeFile(transaction / wide(abandoned) / L"tools/fixture.exe", Bytes{1});
    writeFile(transaction / wide(abandoned) / L"sandbox-profile", Bytes{'L'});
    auto journal = Json{{"version", 1}, {"work", abandoned}}.dump();
    writeFile(transaction / L"operation.json", Bytes(journal.begin(), journal.end()));
    require(store.check(cancel).at("state") == "available" && !fs::exists(transaction / wide(abandoned)),
            "partial profile marker and owned scratch are recoverable");
    ++count;
    auto interruptedCapsule = [&](size_t files) {
      auto work = "work-" + randomId().substr(0, 16);
      auto dir = transaction / wide(work);
      fs::create_directories(dir / L"tools");
      writeFile(dir / L"tools/fixture.exe", tool);
      // Unique parents exceed the store's entry budget as well as its file
      // budget. Empty data files are legitimate runtime inventory members.
      for (size_t i = 1; i < files; ++i) {
        auto child = dir / L"tools" / wide("d" + std::to_string(i));
        fs::create_directory(child);
        std::ofstream file(child / L"payload.dat", std::ios::binary);
        require(file.good(), "large abandoned capsule fixture");
      }
      writeFile(dir / L"sandbox-profile", Bytes{'L'});
      auto text = Json{{"version", 1}, {"work", work}}.dump();
      writeFile(transaction / L"operation.json", Bytes(text.begin(), text.end()));
      return dir;
    };
    {
      auto dir = interruptedCapsule(runtimeFileLimit);
      bool limited = false;
      try {
        capture(dir / L"tools", 128 * 1024 * 1024, cancel, true);
      } catch (const Error& e) {
        limited = std::string(e.what()) == "limit";
      }
      require(limited, "live-store capture still refuses more than 4096 files");
      ++count;
      require(store.check(cancel).at("state") == "available" && !fs::exists(dir) &&
                  !fs::exists(transaction / L"operation.json") && readFile(live / L"surface.dat", 32) == good,
              "check recovers 32768 runtime files plus marker and directory entries without manual cleanup");
      ++count;
    }
    {
      auto dir = interruptedCapsule(4097);
      fs::remove(live / L"surface.dat");
      writeFile(live / L"surface.dat", Bytes{1});
      fs::create_directory(transaction / L"next");
      writeFile(transaction / L"next/surface.dat", good);
      auto text = Json{{"version", 1}, {"store", declared().at("store")},
                       {"files", inventory(Files{{"surface.dat", good}})}}.dump();
      writeFile(transaction / L"complete.json", Bytes(text.begin(), text.end()));
      require(store.check(cancel).at("state") == "available" && !fs::exists(dir) &&
                  !fs::exists(transaction / L"operation.json") && !fs::exists(transaction / L"next") &&
                  readFile(live / L"surface.dat", 32) == good,
              "oversized abandoned capsule cannot block promotion of a completed next generation");
      ++count;
    }
    {
      auto dir = interruptedCapsule(4097);
      fs::remove(live / L"surface.dat");
      writeFile(live / L"surface.dat", Bytes{1});
      require(store.install(Bytes{1}, cancel).at("state") == "available" && !fs::exists(dir) &&
                  !fs::exists(transaction / L"operation.json") && store.check(cancel).at("state") == "available",
              "Install retry automatically clears large abandoned scratch and freshly repairs an invalid store");
      ++count;
    }
    // Larger cleanup bounds retain all link/ancestor/ownership checks. An
    // unsafe fixture is refused intact, never followed into unrelated data.
    fs::create_directory(user / L"scratch-sentinel");
    writeFile(user / L"scratch-sentinel/kept.dat", Bytes{7});
    for (bool reparse : {false, true}) {
      auto work = "work-" + randomId().substr(0, 16);
      auto dir = transaction / wide(work), link = dir / L"tools/unsafe";
      fs::create_directories(dir / L"tools");
      if (reparse) junction(link, user / L"scratch-sentinel");
      else require(CreateHardLinkW(link.c_str(), (user / L"scratch-sentinel/kept.dat").c_str(), nullptr) != FALSE,
                   "scratch hardlink fixture");
      auto text = Json{{"version", 1}, {"work", work}}.dump();
      writeFile(transaction / L"operation.json", Bytes(text.begin(), text.end()));
      auto state = store.check(cancel);
      require(state.at("state") == "failed" && state.at("code") == "integrity" && fs::exists(link) &&
                  fs::exists(transaction / L"operation.json") &&
                  std::ifstream(user / L"scratch-sentinel/kept.dat", std::ios::binary).get() == 7,
              "scratch cleanup refuses links without deleting the journal or outside data");
      if (reparse) require(RemoveDirectoryW(link.c_str()) != FALSE, "remove test junction only");
      else fs::remove(link);
      require(store.check(cancel).at("state") == "available" && !fs::exists(dir),
              "recognized scratch is recoverable after unsafe test input is withdrawn");
      ++count;
    }
    fs::create_directory(transaction / L"previous");
    writeFile(user / L"sentinel.dat", Bytes{5});
    require(CreateHardLinkW((transaction / L"previous/unsafe.dat").c_str(), (user / L"sentinel.dat").c_str(),
                            nullptr) != FALSE,
            "unsafe retired fixture");
    fs::remove(live / L"surface.dat");
    writeFile(live / L"surface.dat", Bytes{1});
    fs::create_directory(transaction / L"next");
    writeFile(transaction / L"next/surface.dat", good);
    require(store.check(cancel).at("state") == "available" &&
                std::ifstream(user / L"sentinel.dat", std::ios::binary).get() == 5,
            "valid completed next is not blocked by unsafe retired data");
    ++count;
    auto emptyWork = "work-" + randomId().substr(0, 16);
    fs::create_directory(transaction / wide(emptyWork));
    auto emptyJournal = Json{{"version", 1}, {"work", emptyWork}}.dump();
    writeFile(transaction / L"operation.json", Bytes(emptyJournal.begin(), emptyJournal.end()));
    require(store.check(cancel).at("state") == "available" && !fs::exists(transaction / wide(emptyWork)),
            "empty owned scratch creation crash recovers");
    ++count;
    auto pendingWork = "work-" + randomId().substr(0, 16);
    fs::create_directory(transaction / wide(pendingWork));
    auto pendingProfile = "LocalOperation" + randomId().substr(0, 32);
    writeFile(transaction / wide(pendingWork) / L"sandbox-profile",
              Bytes(pendingProfile.begin(), pendingProfile.end()));
    auto pendingJournal = Json{{"version", 1}, {"work", pendingWork}}.dump();
    writeFile(transaction / L"operation.json", Bytes(pendingJournal.begin(), pendingJournal.end()));
    require(store.check(cancel).at("state") == "available",
            "profile marker is durable before profile allocation");
    ++count;
    auto until = [&](auto condition) {
      auto begin = GetTickCount64();
      while (!condition() && GetTickCount64() - begin < 5000) Sleep(2);
      require(condition(), "lifecycle state deadline");
    };
    std::atomic<bool> supplied = false;
    std::atomic<int> checks = 0;
    auto check = [&](const std::atomic<bool>& abort) {
      ++checks;
      for (int i = 0; i < 20 && !abort; ++i) Sleep(2);
      return abort      ? Json{{"state", "cancelled"}}
             : supplied ? Json{{"state", "available"}, {"files", inventory(Files{{"surface.dat", good}})}}
                        : Json{{"state", "missing"}};
    };
    auto convert = [&](const Bytes&, const std::atomic<bool>& abort,
                       const std::function<void(const Json&)>& progress) {
      if (progress) progress({{"step", "converting"}, {"percent", 50}});
      for (int i = 0; i < 100 && !abort; ++i) Sleep(2);
      if (abort) return Json{{"state", "cancelled"}};
      supplied = true;
      return check(abort);
    };
    {
      Lifecycle lifecycle(declared(), check, convert);
      auto began = GetTickCount64();
      lifecycle.start();
      require(GetTickCount64() - began < 100, "startup is nonblocking");
      int skeletonFrames = 0;
      while (lifecycle.state().at("busy") == true) {
        ++skeletonFrames;
        Sleep(1);
      }
      require(skeletonFrames > 10 && lifecycle.takePrompt() && !lifecycle.takePrompt(),
              "skeleton frames continue; prompt once");
      ++count;
      std::atomic<bool> meshRunning = true;
      Json attachment;
      std::thread preparing([&] { attachment = lifecycle.awaitSnapshot(meshRunning); });
      std::atomic<bool> finished = false;
      lifecycle.install(Bytes{1}, {}, [&](Json result) {
        require(result.at("state") == "available", "visible completion");
        finished = true;
      });
      until([&] { return !lifecycle.state().at("busy").get<bool>(); });
      preparing.join();
      require(!attachment.is_null() && attachment.contains("inventorySha256") && lifecycle.eligible(),
              "fresh checked epoch attachment");
      until([&] { return finished.load(); });
      require(finished && checks >= 3, "fresh check after install and before attachment");
      lifecycle.stop();
      require(!lifecycle.eligible(), "stop retires attachment");
      ++count;
    }
    {
      Lifecycle reuse(declared(), check, convert);
      reuse.start();
      until([&] { return !reuse.state().at("busy").get<bool>(); });
      require(reuse.eligible() && !reuse.takePrompt(), "valid compatible second launch never prompts");
      reuse.stop();
      ++count;
    }
    supplied = false;
    {
      Lifecycle cancelled(declared(), check, convert);
      cancelled.start();
      until([&] { return !cancelled.state().at("busy").get<bool>(); });
      cancelled.takePrompt();
      std::atomic<bool> done = false;
      cancelled.install(Bytes{1}, {}, [&](Json result) {
        require(result.at("state") == "cancelled", "Cancel stops conversion");
        done = true;
      });
      Sleep(30);
      cancelled.cancel();
      until([&] { return done.load(); });
      require(!cancelled.eligible() && !supplied && !cancelled.takePrompt(),
              "cancelled launch skeleton-only");
      cancelled.stop();
      ++count;
    }
    {
      Lifecycle hiddenJob(declared(), check, convert);
      hiddenJob.start();
      until([&] { return !hiddenJob.state().at("busy").get<bool>(); });
      hiddenJob.takePrompt();
      std::atomic<bool> done = false;
      hiddenJob.install(Bytes{1}, {}, [&](Json result) {
        require(result.at("state") == "cancelled", "hide cancels owned conversion");
        done = true;
      });
      Sleep(30);
      hiddenJob.hide();
      until([&] { return done.load(); });
      require(!supplied && !hiddenJob.eligible(), "hide cancels and suppresses attachment");
      bool refused = false;
      hiddenJob.install(Bytes{1}, {}, [&](Json result) { refused = result.at("state") == "failed"; });
      require(refused, "retired dialog cannot queue another install or clear cancellation");
      hiddenJob.hide();  // repeated native/renderer close notifications are harmless
      hiddenJob.stop();
      ++count;
    }
    {
      Lifecycle next(declared(), check, convert);
      next.start();
      until([&] { return !next.state().at("busy").get<bool>(); });
      require(!next.eligible() && next.takePrompt(), "cancelled unprovisioned launch retries next start");
      next.stop();
      ++count;
    }
    // A close after publication must retain valid bytes but suppress this launch.
    supplied = true;
    {
      Lifecycle completed(declared(), check, convert);
      completed.start();
      until([&] { return !completed.state().at("busy").get<bool>(); });
      completed.hide();
      require(!completed.eligible() && supplied, "close preserves completed publication");
      completed.stop();
      Lifecycle next(declared(), check, convert);
      next.start();
      until([&] { return !next.state().at("busy").get<bool>(); });
      require(next.eligible() && !next.takePrompt(), "completed generation reused silently after close");
      next.stop();
      ++count;
    }
    // Exercise lifecycle cancellation against the real contained converter/store,
    // not just callbacks. The worker deliberately blocks in IPC after progress.
    for (bool quit : {false, true}) {
      auto parent = root / (quit ? L"quit-user" : L"hide-user");
      fs::create_directory(parent);
      auto waitingManifest = manifest;
      waitingManifest["prerequisite"]["install"]["args"][0] = "--convert-wait";
      Store waiting(op.packageRoot, waitingManifest);
      waiting.testParent = parent;
      Lifecycle owned(waitingManifest.at("prerequisite"),
                      [&](const std::atomic<bool>& abort) { return waiting.check(abort); },
                      [&](const Bytes& bytes, const std::atomic<bool>& abort, const auto& progress) {
                        return waiting.install(bytes, abort, progress);
                      });
      owned.start();
      until([&] { return !owned.state().at("busy").get<bool>(); });
      require(owned.takePrompt(), "isolated missing store asks once");
      std::atomic<bool> converting = false, done = false;
      owned.install(Bytes{'n', 'e', 'u', 't', 'r', 'a', 'l'},
                    [&](Json) { converting = true; },
                    [&](Json result) { require(result.at("state") == "cancelled", "owned converter cancelled"); done = true; });
      until([&] { return converting.load(); });
      auto begin = GetTickCount64();
      if (quit) owned.stop();
      else owned.hide();
      require(GetTickCount64() - begin < (quit ? 5000 : 100), "close is prompt and quit is bounded");
      until([&] { return done.load(); });
      require(!owned.eligible() && !fs::exists(parent / L"SurfaceData"), "interrupted conversion never publishes");
      owned.stop();
      require(waiting.check(cancel).at("state") == "missing", "next check recovers cancelled transaction");
      // Retry with the ordinary converter to prove recovery permits provisioning.
      Store retry(op.packageRoot, manifest);
      retry.testParent = parent;
      require(retry.install(Bytes{1}, cancel).at("state") == "available", "reinstall repairs after owned close");
      ++count;
    }
    supplied = true;
    {
      Lifecycle changed(declared(), check, convert);
      changed.start();
      until([&] { return !changed.state().at("busy").get<bool>(); });
      supplied = false;
      std::atomic<bool> mesh = true;
      Json attestation;
      std::thread preparing([&] { attestation = changed.awaitSnapshot(mesh); });
      until([&] { return !changed.state().at("available").get<bool>(); });
      require(changed.takePrompt(), "tampering before attachment requests setup");
      std::atomic<bool> done = false;
      changed.install(Bytes{1}, {}, [&](Json) { done = true; });
      until([&] { return done.load(); });
      preparing.join();
      require(!attestation.is_null() && changed.eligible(),
              "repaired current epoch can attach after fresh check");
      changed.stop();
      ++count;
    }
    supplied = false;
    {
      Lifecycle stopped(declared(), check, convert);
      stopped.start();
      stopped.stop();
      require(!stopped.eligible() && !stopped.takePrompt(), "late check cannot revive stopped epoch");
      ++count;
    }
    {
      Lifecycle retry(declared(), check, convert);
      retry.start();
      until([&] { return !retry.state().at("busy").get<bool>(); });
      require(retry.takePrompt(), "unprovisioned next launch asks again");
      retry.stop();
      ++count;
    }
    std::cout << "prerequisite native: " << count << " cases passed" << std::endl;
    return 0;
  } catch (const std::exception& e) {
    std::cerr << "prerequisite native failed: " << e.what() << std::endl;
    return 1;
  }
}
