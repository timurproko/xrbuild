// Independently validating neutral processor. Kept separate from the data-only
// converter: Shell known-folder imports must not enter a Win32k-denied tool.
#include "prerequisite_runtime.h"
#include <shlobj.h>
using namespace prerequisite;
namespace meshfixture {
void transfer(HANDLE handle, void* data, DWORD bytes, bool writing) {
  auto cursor = static_cast<char*>(data);
  while (bytes) { DWORD count = 0;
    if (!(writing ? WriteFile(handle,cursor,bytes,&count,nullptr) : ReadFile(handle,cursor,bytes,&count,nullptr)) || !count) throw Error("interrupted");
    cursor += count; bytes -= count;
  }
}
Json readPacket() {
  uint32_t header[3]{}; transfer(GetStdHandle(STD_INPUT_HANDLE), header, 12, false);
  if (header[0] != 0x314d5258 || header[1] > 16384 || header[2] != 0) throw Error("format");
  std::string text(header[1], 0); transfer(GetStdHandle(STD_INPUT_HANDLE), text.data(), header[1], false);
  return Json::parse(text);
}
void packet(Json value, const std::vector<char>& payload = {}) {
  const auto text = value.dump(); uint32_t header[]{0x314d5258, uint32_t(text.size()), uint32_t(payload.size())};
  transfer(GetStdHandle(STD_OUTPUT_HANDLE), header, 12, true);
  transfer(GetStdHandle(STD_OUTPUT_HANDLE), const_cast<char*>(text.data()), DWORD(text.size()), true);
  if (!payload.empty()) transfer(GetStdHandle(STD_OUTPUT_HANDLE), const_cast<char*>(payload.data()), DWORD(payload.size()), true);
}
int processor(const std::string& child) {
  if (!safePath(child) || child.find('/') != std::string::npos) return 4;
  auto start = readPacket();
  PWSTR folder = nullptr;
  if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_DEFAULT, nullptr, &folder))) return 5;
  auto root = std::filesystem::path(folder) / wide(child); CoTaskMemFree(folder);
  std::atomic<bool> cancel = false;
  const auto files = capture(root, 1024, cancel);
  if (files.size() != 1 || files.at("surface.dat") != Bytes{'s','u','r','f','a','c','e','-','v','1'}) return 6;
  // Capture/domain-check the exact consumed immutable bytes, not a remembered availability bit.
  const auto text = inventory(files).dump();
  const auto& proof = start.at("prerequisite");
  if (proof.at("inventorySha256") != hash(Bytes(text.begin(), text.end())) ||
      proof.at("store") != Json{{"schema","surface-store"},{"version",1},{"compatibility","cpu-one"}}) return 7;
  start["type"] = "ready"; packet(start);
  for (;;) {
    const auto request = readPacket();
    if (request.at("type") == "stop") return 0;
    if (request.at("type") != "frame") return 8;
    const float vertices[]{0,0,0,.01f,0,0,0,.01f,0}; const uint32_t indices[]{0,1,2};
    std::vector<char> payload(sizeof(vertices)+sizeof(indices));
    memcpy(payload.data(),vertices,sizeof(vertices)); memcpy(payload.data()+sizeof(vertices),indices,sizeof(indices));
    const auto meshes = request.at("hands").empty() ? Json::array() : Json::array({{{"id",request.at("hands")[0].at("id")},{"topology","triangle"},{"vertices",3},{"indices",3},{"normals",false}}});
    if (meshes.empty()) payload.clear();
    packet({{"type","result"},{"version",start.at("version")},{"runId",start.at("runId")},{"settingsGeneration",1},
      {"epoch",request.at("epoch")},{"sequence",request.at("sequence")},{"revision",request.at("revision")},
      {"meshes",meshes}},payload);
  }
}
}
int main(int argc, char** argv) {
  try { if (argc == 3 && std::string(argv[1]) == "--processor") return meshfixture::processor(argv[2]); }
  catch (...) { return 9; }
  return 2;
}
