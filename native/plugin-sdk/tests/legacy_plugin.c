/* Frozen ABI 1.0 fixture. Deliberately does not include the current SDK header. */
#include <stdint.h>
#include <stddef.h>
#include <string.h>
struct HandFrame; struct Image;
typedef struct LegacyHost {
  uint32_t size; void* ctx;
  void(__cdecl* log)(void*, int32_t, const char*);
  double(__cdecl* now_ms)(void*);
  void(__cdecl* publish_hands)(void*, const struct HandFrame*);
  void(__cdecl* set_input_status)(void*, int32_t, float, const char*);
  void(__cdecl* publish_image)(void*, const struct Image*);
  void(__cdecl* lifecycle)(void*, int32_t, const char*);
} LegacyHost;
typedef struct Info {
  uint32_t size; uint16_t major, minor; int32_t role;
  char name[32], version[32], description[128];
} Info;
typedef struct InputApi {
  uint32_t size;
  const char*(__cdecl* error)(void*);
  int32_t(__cdecl* start)(void*);
  void(__cdecl* stop)(void*);
  void(__cdecl* destroy)(void*);
} InputApi;
static const char* __cdecl error(void* self) { (void)self; return ""; }
static int32_t __cdecl start(void* self) {
  const LegacyHost* host = (const LegacyHost*)self;
  host->set_input_status(host->ctx, 1, 60, "legacy running");
  return host->now_ms(host->ctx) > 0 ? 0 : 1;
}
static void __cdecl stop(void* self) { (void)self; }
static const InputApi api = { sizeof(InputApi), error, start, stop, stop };
__declspec(dllexport) int32_t __cdecl xrb_plugin_query(Info* info) {
  info->major = 1; info->minor = 0; info->role = 1;
  strcpy(info->name, "legacy"); strcpy(info->version, "1.0"); strcpy(info->description, "Frozen ABI fixture"); return 0;
}
__declspec(dllexport) void* __cdecl xrb_input_create(const LegacyHost* host, const char* config, const InputApi** out) {
  (void)config;
  if (host->size < sizeof(LegacyHost)) return NULL;
  *out = &api; return (void*)host;
}
