#pragma once
#include <memory>
#include <string>
#include "json_util.h"
// Optional package-owned drawing only. No dependency on providers, camera leases or CEF.
class PackagedMesh {
 public:
  PackagedMesh();
  ~PackagedMesh();
  // Empty descriptor means skeleton fallback. All runtime paths are resolved beneath root.
  nlohmann::json start(const std::wstring& root, const nlohmann::json& selection);
  bool stop();
  std::string status() const;
 private:
  struct Impl;
  std::unique_ptr<Impl> p;
};
