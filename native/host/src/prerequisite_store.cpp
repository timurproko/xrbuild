#include "prerequisite_runtime.h"
#include <shlobj.h>
#include <sddl.h>
#include <aclapi.h>
#include <userenv.h>
#include <algorithm>
#include <set>
namespace prerequisite {
namespace fs = std::filesystem;
namespace {
bool present(const fs::path& path) {
  const auto attributes = GetFileAttributesW(path.c_str());
  if (attributes != INVALID_FILE_ATTRIBUTES) return true;
  const auto error = GetLastError();
  if (error == ERROR_FILE_NOT_FOUND || error == ERROR_PATH_NOT_FOUND) return false;
  throw Error("permission");
}
Json readJson(const fs::path& path) {
  auto b = readFile(path, 1048576);
  return Json::parse(b);
}
void record(const fs::path& path, const Json& value) {
  auto text = value.dump();
  auto next = path;
  next += L".pending";
  if (fs::exists(next)) {
    readFile(next, 1048576);
    fs::remove(next);
  }
  writeFile(next, Bytes(text.begin(), text.end()));
  if (!MoveFileExW(next.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH))
    throw Error("permission");
}
struct Lock {
  Handle handle;
  bool held = false;
  Lock(const fs::path& path, const std::atomic<bool>& cancel) {
    auto sid = userSid();
    auto canonical = fs::absolute(path).lexically_normal().make_preferred().wstring();
    std::transform(canonical.begin(), canonical.end(), canonical.begin(), towlower);
    auto identity = sid + ":" + utf8(canonical);
    auto name = L"Global\\LocalPrerequisite-" + wide(hash(Bytes(identity.begin(), identity.end())));
    PSECURITY_DESCRIPTOR sd = nullptr;
    auto acl = L"O:" + wide(sid) + L"D:P(A;;GA;;;" + wide(sid) + L")";
    if (!ConvertStringSecurityDescriptorToSecurityDescriptorW(acl.c_str(), SDDL_REVISION_1, &sd, nullptr))
      throw Error("permission");
    SECURITY_ATTRIBUTES sa{sizeof(sa), sd, FALSE};
    handle.reset(CreateMutexW(&sa, FALSE, name.c_str()));
    LocalFree(sd);
    if (!handle) throw Error("permission");
    PSID owner = nullptr;
    PSECURITY_DESCRIPTOR existing = nullptr;
    if (GetSecurityInfo(handle.value, SE_KERNEL_OBJECT, OWNER_SECURITY_INFORMATION, &owner, nullptr, nullptr,
                        nullptr, &existing))
      throw Error("permission");
    PSID expected = nullptr;
    bool same = ConvertStringSidToSidW(wide(sid).c_str(), &expected) && EqualSid(owner, expected);
    if (expected) LocalFree(expected);
    LocalFree(existing);
    if (!same) throw Error("permission");
    for (;;) {
      if (cancel) throw Error("interrupted");
      auto wait = WaitForSingleObject(handle.value, 25);
      if (wait == WAIT_OBJECT_0 || wait == WAIT_ABANDONED) {
        held = true;
        break;
      }
      if (wait != WAIT_TIMEOUT) throw Error("permission");
    }
  }
  ~Lock() {
    if (held) ReleaseMutex(handle.value);
  }
};
void removeOwned(const fs::path& path, uint64_t ceiling, const std::atomic<bool>& cancel,
                 bool operationScratch = false) {
  if (!present(path)) return;
  // Delete through pinned handles. A pathname replacement cannot turn cleanup
  // into traversal through a junction or remove an unrelated replacement.
  auto expected = operationScratch ? captureOperationScratch(path, ceiling, cancel)
                                   : capture(path, ceiling, cancel, true);
  auto pins = pinDirectories(path.parent_path());
  std::function<void(const fs::path&)> erase = [&](const fs::path& p) {
    if (cancel) throw Error("interrupted");
    Handle h(CreateFileW(p.c_str(), DELETE | FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE,
                         nullptr, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS,
                         nullptr));
    BY_HANDLE_FILE_INFORMATION info{};
    if (!h || !GetFileInformationByHandle(h.value, &info) ||
        info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT)
      throw Error("integrity");
    if (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
      for (const auto& e : fs::directory_iterator(p)) erase(e.path());
    } else {
      auto name = utf8(p.lexically_relative(path).generic_wstring());
      if (info.nNumberOfLinks != 1 || !expected.count(name)) throw Error("integrity");
    }
    FILE_DISPOSITION_INFO disposition{TRUE};
    if (!SetFileInformationByHandle(h.value, FileDispositionInfo, &disposition, sizeof(disposition)))
      throw Error("permission");
  };
  erase(path);
}
void moveGeneration(const fs::path& from, const fs::path& to) {
  if (!MoveFileExW(from.c_str(), to.c_str(), MOVEFILE_WRITE_THROUGH)) throw Error("permission");
}
Json normalized(const Json& j) {
  Json out{{"state", j.at("state")}};
  if (j.contains("code")) out["code"] = j.at("code");
  return out;
}
}  // namespace
Store::Store(fs::path packageRoot, Json manifest, RuntimeRoot runtimeRoot)
    : root_(std::move(packageRoot)),
      runtimeRoot_(std::move(runtimeRoot)),
      manifest_(std::move(manifest)),
      declaration_(declaration(manifest_.at("prerequisite"))) {}
Json Store::check(const std::atomic<bool>& cancel) { return transact(nullptr, cancel, {}); }
Json Store::install(const Bytes& b, const std::atomic<bool>& cancel,
                    const std::function<void(const Json&)>& progress) {
  return transact(&b, cancel, progress);
}
Json Store::transact(const Bytes* input, const std::atomic<bool>& cancel,
                     const std::function<void(const Json&)>& progress) {
  try {
    // Resolved before the store lock: waiting for a mesh runtime never holds other apps' store transactions.
    const fs::path packageRoot = runtimeRoot_ ? runtimeRoot_(cancel) : root_;
    fs::path parent;
#ifdef PREREQUISITE_TESTING
    if (!testParent.empty())
      parent = fs::absolute(testParent);
    else
#endif
    {
      PWSTR folder = nullptr;
      if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_DONT_VERIFY, nullptr, &folder)))
        throw Error("permission");
      parent = folder;
      CoTaskMemFree(folder);
    }
    auto child = declaration_.at("store").at("child").get<std::string>();
    auto live = parent / wide(child);
    auto canonicalChild = child;
    std::transform(canonicalChild.begin(), canonicalChild.end(), canonicalChild.begin(),
                   [](unsigned char c) { return char(tolower(c)); });
    auto txn = parent / wide(".prerequisite-" +
                             hash(Bytes(canonicalChild.begin(), canonicalChild.end())).substr(0, 24));
    // Validate known-folder ancestry without creating an alternate user root.
    if (GetDriveTypeW(parent.root_path().c_str()) != DRIVE_FIXED || !fs::is_directory(parent))
      throw Error("permission");
    auto parentPins = pinDirectories(parent);
    Lock lock(live, cancel);
    auto limits = declaration_.at("limits");
    auto max = limits.at("storeBytes").get<uint64_t>();
    auto scratchMax = limits.at("scratchBytes").get<uint64_t>();
    const Json claim{{"version", 1}, {"store", declaration_.at("store")}};
    if (!fs::exists(txn)) fs::create_directory(txn);
    if (!fs::exists(txn / L"claim.json")) {
      // Creation and the first claim write are also crash points. Only an empty
      // reserved root or its single bounded initial pending record is adoptable.
      for (const auto& entry : fs::directory_iterator(txn))
        if (entry.path().filename() != L"claim.json.pending") throw Error("integrity");
      if (fs::exists(txn / L"claim.json.pending")) {
        auto bytes = readFile(txn / L"claim.json.pending", 65536);
        auto pending = Json::parse(bytes, nullptr, false);
        if (!pending.is_discarded() && pending != claim) throw Error("compatibility");
        fs::remove(txn /
                   L"claim.json.pending");  // recognized incomplete initial metadata, no store was touched
      }
      record(txn / L"claim.json", claim);
    }
    if (readJson(txn / L"claim.json") != claim) throw Error("compatibility");
    auto transactionPins = pinDirectories(txn);
    auto next = txn / L"next", previous = txn / L"previous";
    Json retained = fs::exists(txn / L"retained.json") ? readJson(txn / L"retained.json") : Json::array();
    std::set<std::wstring> retainedNames;
    if (!retained.is_array() || retained.size() > 4096) throw Error("integrity");
    for (const auto& item : retained) {
      auto name = item.get<std::string>();
      if (name.size() != 25 || name.rfind("retained-", 0) != 0 ||
          name.substr(9).find_first_not_of("0123456789abcdef") != std::string::npos ||
          !retainedNames.insert(wide(name)).second)
        throw Error("integrity");
    }
    auto retirePrevious = [&] {
      if (!present(previous)) return;
      bool known = false;
      try {
        if (fs::exists(txn / L"retired.json")) {
          auto expected = readJson(txn / L"retired.json");
          auto actual = inventory(capture(previous, max, cancel));
          if (expected.is_array() && expected.size() == actual.size()) {
            known = true;
            for (size_t i = 0; i < actual.size(); ++i)
              if (expected[i].at("file") != actual[i].at("file")) known = false;
          }
        }
      } catch (...) {
        if (cancel) throw;
        known = false;
      }
      if (known) {
        try {
          removeOwned(previous, max, cancel);
        } catch (...) {
          if (cancel) throw;
          known = false;
        }
      }
      if (!known && present(previous)) {
        if (retained.size() >= 4096) throw Error("limit");
        const auto name = "retained-" + randomId().substr(0, 16);
        retained.push_back(name);
        record(txn / L"retained.json", retained);
        retainedNames.insert(wide(name));
        moveGeneration(previous, txn / wide(name));
      }
      if (fs::exists(txn / L"retired.json")) fs::remove(txn / L"retired.json");
    };
    auto beforeRetire = [&] {
      record(txn / L"retired.json",
             fs::exists(txn / L"owned.json") ? readJson(txn / L"owned.json") : Json::array());
    };
    auto point = [&](const char* label) {
#ifdef PREREQUISITE_TESTING
      if (killPoint) killPoint(label);
#endif
    };
    // Recover only the precise operation recorded before creating its directory.
    if (fs::exists(txn / L"operation.json.pending")) {
      readFile(txn / L"operation.json.pending", 65536);
      fs::remove(txn / L"operation.json.pending");
    }  // work starts only after atomic journal publication
    if (fs::exists(txn / L"operation.json")) {
      auto operation = readJson(txn / L"operation.json");
      keys(operation, {"version", "work"}, {"version", "work"});
      auto work = operation.at("work").get<std::string>();
      if (operation.at("version") != 1 || work.size() != 21 || work.rfind("work-", 0) != 0 ||
          work.substr(5).find_first_not_of("0123456789abcdef") != std::string::npos)
        throw Error("integrity");
      auto dir = txn / wide(work);
      if (fs::exists(dir / L"sandbox-profile")) {
        auto b = readFile(dir / L"sandbox-profile", 128);
        auto profile = std::string(b.begin(), b.end());
        if (profile.size() == 46 && profile.rfind("LocalOperation", 0) == 0 &&
            profile.substr(14).find_first_not_of("0123456789abcdef") == std::string::npos) {
          auto removed = DeleteAppContainerProfile(wide(profile).c_str());
          if (FAILED(removed) && removed != HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND) &&
              removed != HRESULT_FROM_WIN32(ERROR_PATH_NOT_FOUND) &&
              removed != HRESULT_FROM_WIN32(ERROR_NOT_FOUND))
            throw Error("permission");
        }  // partial marker precedes profile creation, never names an arbitrary profile
      }
      if (fs::exists(dir)) {
        // Runtime files consume scratchBytes; the only additional file is the
        // bounded profile marker read above. Store verification keeps its own
        // smaller file/entry limits, including for next/previous cleanup.
        removeOwned(dir, scratchMax + 128, cancel, true);
      }
      fs::remove(txn / L"operation.json");
    }
    for (const auto& e : fs::directory_iterator(txn)) {
      auto n = e.path().filename().wstring();
      if (n != L"claim.json" && n != L"next" && n != L"previous" && n != L"complete.json" &&
          n != L"complete.json.pending" && n != L"claim.json.pending" && n != L"owned.json" &&
          n != L"owned.json.pending" && n != L"retired.json" && n != L"retired.json.pending" &&
          n != L"retained.json" && n != L"retained.json.pending" && !retainedNames.count(n))
        throw Error("integrity");
      auto attr = GetFileAttributesW(e.path().c_str());
      if (attr == INVALID_FILE_ATTRIBUTES ||
          (attr & FILE_ATTRIBUTE_REPARSE_POINT) && n != L"previous" && !retainedNames.count(n))
        throw Error("integrity");
    }
    auto execute = [&](Files files, bool install, const Bytes* archive) -> Result {
      auto work = "work-" + randomId().substr(0, 16);
      record(txn / L"operation.json", {{"version", 1}, {"work", work}});
      Operation op;
      op.packageRoot = packageRoot;
      op.declaration = declaration_;
      op.packageInventory = manifest_.at("files");
      op.store = std::move(files);
      op.install = install;
      if (archive) op.input = *archive;
      op.scratch = txn / wide(work);
      try {
        auto r = run(op, cancel, progress);
        if (fs::exists(op.scratch)) throw Error("permission");
        fs::remove(txn / L"operation.json");
        return r;
      } catch (...) {
        if (!fs::exists(op.scratch)) fs::remove(txn / L"operation.json");
        throw;
      }
    };
    auto validate = [&](const fs::path& path) -> Json {
      if (!fs::exists(path)) return {{"state", "missing"}};
      try {
        auto result = execute(capture(path, max, cancel), false, nullptr).terminal;
        auto out = normalized(result);
        if (result.at("state") == "available") out["files"] = result.at("files");
        return out;
      } catch (const Error& e) {
        if (cancel || std::string(e.what()) == "permission" || std::string(e.what()) == "interrupted") throw;
        return {{"state", "invalid"}, {"code", e.what()}};
      }
    };
    auto complete = txn / L"complete.json";
    bool recorded = fs::exists(complete);
    if (fs::exists(txn / L"complete.json.pending")) {
      readFile(txn / L"complete.json.pending", 1048576);
      fs::remove(txn / L"complete.json.pending");
    }  // reconstruct only from a freshly validated next snapshot
    if (recorded) {
      auto p = readJson(complete);
      keys(p, {"version", "store", "files"}, {"version", "store", "files"});
      if (p.at("version") != 1 || p.at("store") != declaration_.at("store")) throw Error("integrity");
    }
    // A durable completion record only makes next eligible for fresh validation.
    // Never demand that corrupt previous data validate before promoting good next.
    const auto nextState = present(next) ? validate(next) : Json{{"state", "missing"}};
    if (nextState.at("state") == "available") {
      const auto files = nextState.at("files");
      if (recorded && files != readJson(complete).at("files")) throw Error("integrity");
      if (!recorded)
        record(complete, {{"version", 1}, {"store", declaration_.at("store")}, {"files", files}});
      if (present(live)) {
        retirePrevious();
        beforeRetire();
        moveGeneration(live, previous);
        point("retired");
      }
      moveGeneration(next, live);
      point("promoted");
    }
    auto current = validate(live);
    if (current.at("state") != "available" && present(previous) &&
        validate(previous).at("state") == "available") {
      if (present(live)) {
        if (present(next)) removeOwned(next, max, cancel);
        moveGeneration(live, next);
      }
      moveGeneration(previous, live);
      point("restored");
      current = validate(live);
    }
    if (current.at("state") == "available") {
      record(txn / L"owned.json", current.at("files"));
      removeOwned(next, max, cancel);
      try {
        retirePrevious();
      } catch (const Error&) {
        if (cancel) throw;
      }
      if (fs::exists(complete)) fs::remove(complete);
      return current;
    }
    if (!input) return current;
    if (input->size() > limits.at("archiveBytes").get<uint64_t>()) throw Error("limit");
    // Invalid recognized retired bytes never block fresh conversion. Unknown or
    // linked entries are preserved/refused by removeOwned, not followed/deleted.
    removeOwned(next, max, cancel);
    retirePrevious();
    if (fs::exists(complete)) fs::remove(complete);
    Files old;
    if (present(live)) try {
        old = capture(live, max, cancel);
      } catch (const Error&) {
        if (cancel) throw;
      }
    auto candidate = execute(std::move(old), true, input);
    if (candidate.terminal.at("state") != "candidate") return normalized(candidate.terminal);
    auto checked = execute(candidate.candidate, false, nullptr);
    if (checked.terminal.at("state") != "available") return normalized(checked.terminal);
    point("before-candidate");
    fs::create_directory(next);
    for (const auto& [file, b] : candidate.candidate) {
      auto p = next / wide(file);
      fs::create_directories(p.parent_path());
      writeFile(p, b);
    }
    point("candidate-written");
    point("before-complete");
    record(complete,
           {{"version", 1}, {"store", declaration_.at("store")}, {"files", inventory(candidate.candidate)}});
    point("completed");
    if (cancel) throw Error("interrupted");
    if (present(live)) {
      point("before-retire-record");
      beforeRetire();
      point("before-retire");
      moveGeneration(live, previous);
      point("retired");
    }
    point("before-promote");
    moveGeneration(next, live);
    point("promoted");
    current = validate(live);
    if (current.at("state") != "available") throw Error("integrity");
    point("before-owned-record");
    record(txn / L"owned.json", current.at("files"));
    point("before-cleanup");
    try {
      retirePrevious();
    } catch (const Error&) {
      if (cancel) throw;
    }
    fs::remove(complete);
    point("cleaned");
    return current;
  } catch (const Error& e) {
    return {{"state", cancel ? "cancelled" : "failed"}, {"code", e.what()}};
  } catch (...) {
    return {{"state", cancel ? "cancelled" : "failed"}, {"code", "internal"}};
  }
}
}  // namespace prerequisite
