#pragma once
#include <string>

// One log for the whole process: every line goes to stdout and to
// <data dir>\logs\host.log (previous run kept as .prev).
namespace logx {
void open(const std::wstring& dir);
void close();
void line(const char* fmt, ...);
std::wstring dataDir();   // APP_HOST_DATA_DIR (the panel's folder), else %LOCALAPPDATA%\<exe name>
}  // namespace logx

#define LOGI(...) ::logx::line(__VA_ARGS__)

std::wstring widen(const std::string& s);
std::string narrow(const std::wstring& w);
