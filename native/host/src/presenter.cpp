#include "presenter.h"

#include <d3dcompiler.h>
#include <dxgi1_6.h>
#include <wincodec.h>
#include <windowsx.h>

#include <stdexcept>
#include <string>
#include <vector>

#include "log.h"
#include "host_channel.h"

using Microsoft::WRL::ComPtr;

static void check(HRESULT hr, const char* what) {
  if (FAILED(hr)) {
    char b[160];
    sprintf_s(b, "%s failed (0x%08lX)", what, (unsigned long)hr);
    throw std::runtime_error(b);
  }
}

static const char* kBlitHlsl = R"(
Texture2D tex0 : register(t0);
SamplerState smp0 : register(s0);
struct VSOut { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };
VSOut VSBlit(uint id : SV_VertexID) {
  float2 p = float2((id << 1) & 2, id & 2);
  VSOut o; o.pos = float4(p * float2(2, -2) + float2(-1, 1), 0, 1); o.uv = p; return o;
}
float4 PSBlit(VSOut i) : SV_Target { return float4(tex0.Sample(smp0, i.uv).rgb, 1); }
)";

bool highPerformanceAdapter(LUID* luid) {
  ComPtr<IDXGIFactory6> f6;
  ComPtr<IDXGIAdapter1> adapter;
  if (FAILED(CreateDXGIFactory1(IID_PPV_ARGS(&f6))) ||
      FAILED(f6->EnumAdapterByGpuPreference(0, DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE, IID_PPV_ARGS(&adapter))))
    return false;
  DXGI_ADAPTER_DESC1 d{};
  adapter->GetDesc1(&d);
  *luid = d.AdapterLuid;
  return true;
}


LRESULT CALLBACK Presenter::wndProc(HWND h, UINT m, WPARAM w, LPARAM l) {
  auto* self = reinterpret_cast<Presenter*>(GetWindowLongPtrW(h, GWLP_USERDATA));
  switch (m) {
    case WM_SIZE:
      if (self) {
        self->clientW_ = LOWORD(l), self->clientH_ = HIWORD(l);
        if (self->onResize) self->onResize();
      }
      return 0;
    case WM_SETCURSOR:
      if (self && self->hideCursor && LOWORD(l) == HTCLIENT) {
        SetCursor(nullptr);
        return TRUE;
      }
      break;
    case WM_SETFOCUS:
    case WM_KILLFOCUS:
      if (self && self->onFocus) self->onFocus(m == WM_SETFOCUS);
      break;
    case WM_CAPTURECHANGED:
      if (self && self->onCaptureLost && !self->releasingCapture_) self->onCaptureLost();
      break;
    case WM_IME_SETCONTEXT:
      if (self && self->onIme) l &= ~ISC_SHOWUICOMPOSITIONWINDOW;  // the page renders its own composition
      break;
    case WM_IME_STARTCOMPOSITION:
    case WM_IME_COMPOSITION:
    case WM_IME_ENDCOMPOSITION:
      if (self && self->onIme && self->onIme(m, w, l)) return 0;
      break;
    case WM_KEYDOWN:
      [[fallthrough]];
    case WM_KEYUP:
    case WM_CHAR:
    case WM_SYSKEYDOWN:
    case WM_SYSKEYUP:
    case WM_SYSCHAR:
      if (self && self->onKey) self->onKey(m, w, l);
      return 0;
    case WM_CLOSE:
      if (self && self->onQuit) self->onQuit();
      return 0;
    case WM_MOUSEMOVE:
    case WM_LBUTTONDOWN:
    case WM_LBUTTONDBLCLK:
    case WM_LBUTTONUP:
    case WM_MBUTTONDOWN:
    case WM_MBUTTONDBLCLK:
    case WM_MBUTTONUP:
    case WM_RBUTTONDOWN:
    case WM_RBUTTONDBLCLK:
    case WM_RBUTTONUP:
    case WM_MOUSEWHEEL:
    case WM_MOUSEHWHEEL:
      if (self && self->onMouse) {
        const bool wheel = m == WM_MOUSEWHEEL || m == WM_MOUSEHWHEEL;
        if (const auto in = nativeinput::translate(m, w, l, (GetKeyState(VK_MENU) & 0x8000) != 0, wheel ? h : nullptr)) {
          // Keep a drag delivered to the page while a button is held; release reports no false capture loss.
          if (in->action == nativeinput::MouseAction::Down) SetCapture(h);
          self->onMouse(*in);
          if (in->action == nativeinput::MouseAction::Up && GetCapture() == h &&
              !(in->flags & (nativeinput::kLeftButton | nativeinput::kMiddleButton | nativeinput::kRightButton))) {
            self->releasingCapture_ = true; ReleaseCapture(); self->releasingCapture_ = false;
          }
        }
      }
      return 0;
  }
  return DefWindowProcW(h, m, w, l);
}

Presenter::~Presenter() {
  if (hwnd_) ShowWindow(hwnd_, SW_HIDE);
  if (previousForeground_ && IsWindow(previousForeground_)) {
    // Return the keyboard and z-order to the window that launched the presentation. Without this,
    // Windows may activate an unrelated window when the topmost host disappears.
    const DWORD currentThread = GetCurrentThreadId();
    const DWORD previousThread = GetWindowThreadProcessId(previousForeground_, nullptr);
    const bool attached = previousThread && previousThread != currentThread &&
                          AttachThreadInput(currentThread, previousThread, TRUE);
    BringWindowToTop(previousForeground_);
    SetForegroundWindow(previousForeground_);
    if (attached) AttachThreadInput(currentThread, previousThread, FALSE);
  }
  closeWindow();
}
void Presenter::closeWindow() {
  if (frameWaitable_) CloseHandle(frameWaitable_);
  frameWaitable_ = nullptr;
  const auto window = hwnd_;
  hwnd_ = nullptr;
  if (window) DestroyWindow(window);
}

static RECT windowedRectOn(const RECT& monitor, int desiredW = 1520, int desiredH = 856) {
  const int w = (std::max)(1, (std::min)(desiredW, int(monitor.right - monitor.left) - 80));
  const int h = (std::max)(1, (std::min)(desiredH, int(monitor.bottom - monitor.top) - 80));
  // Browser --window-size addresses the decorated window. Keep the native host's outer
  // rectangle on that same contract so Desktop and WebXR windows are pixel-identical.
  const int x = monitor.left + (monitor.right - monitor.left - w) / 2;
  const int y = monitor.top + (monitor.bottom - monitor.top - h) / 2;
  return {x, y, x + w, y + h};
}

void Presenter::createWindow(const RECT& rect, bool fullscreen, const wchar_t* title, bool windowedOnMonitor,
                             int windowW, int windowH) {
  previousForeground_ = GetForegroundWindow();
  WNDCLASSEXW wc{};
  wc.cbSize = sizeof(wc);
  wc.lpfnWndProc = wndProc;
  wc.hInstance = GetModuleHandleW(nullptr);
  wc.lpszClassName = L"XRHostWindow";
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  wc.hIcon = iconBig;
  wc.hIconSm = iconSmall;
  RegisterClassExW(&wc);
  int w = rect.right - rect.left, h = rect.bottom - rect.top;
  const DWORD visible = holdWindow ? 0 : WS_VISIBLE;
  fullscreen_ = fullscreen, fullscreenRect_ = rect;
  if (fullscreen) {
    // A selected fullscreen display is a presentation surface: keep it above the panel,
    // taskbar, notifications, and other ordinary windows until the host exits.
    hwnd_ = CreateWindowExW(WS_EX_TOPMOST, wc.lpszClassName, title, WS_POPUP | visible, rect.left, rect.top, w, h,
                            nullptr, nullptr, wc.hInstance, nullptr);
  } else {
    RECT r{0, 0, w, h};
    AdjustWindowRect(&r, WS_OVERLAPPEDWINDOW, FALSE);
    if (windowedOnMonitor) windowedRect_ = windowedRectOn(rect, windowW > 0 ? windowW : 1520, windowH > 0 ? windowH : 856);
    hwnd_ = CreateWindowExW(0, wc.lpszClassName, title, WS_OVERLAPPEDWINDOW | visible,
                            windowedOnMonitor ? windowedRect_.left : CW_USEDEFAULT,
                            windowedOnMonitor ? windowedRect_.top : CW_USEDEFAULT,
                            windowedOnMonitor ? windowedRect_.right - windowedRect_.left : r.right - r.left,
                            windowedOnMonitor ? windowedRect_.bottom - windowedRect_.top : r.bottom - r.top,
                            nullptr, nullptr, wc.hInstance, nullptr);
  }
  if (!hwnd_) throw std::runtime_error("CreateWindow failed");
  if (iconBig) SendMessageW(hwnd_, WM_SETICON, ICON_BIG, (LPARAM)iconBig);
  if (iconSmall) SendMessageW(hwnd_, WM_SETICON, ICON_SMALL, (LPARAM)iconSmall);
  SetWindowLongPtrW(hwnd_, GWLP_USERDATA, (LONG_PTR)this);
  if (!fullscreen) GetWindowRect(hwnd_, &windowedRect_);
  RECT client{};
  GetClientRect(hwnd_, &client);
  clientW_ = client.right - client.left;
  clientH_ = client.bottom - client.top;
  if (!holdWindow) showWindow();
}

void Presenter::showWindow() {
  if (hidden) {
    ShowWindow(hwnd_, SW_HIDE);
    return;
  }
  ShowWindow(hwnd_, SW_SHOW);
  UpdateWindow(hwnd_);

  // Windows can reject SetForegroundWindow when the panel was launched from a browser and is no
  // longer the foreground process. Temporarily join the foreground thread's input queue so the new
  // presentation window is activated immediately and Esc works without a preparatory mouse click.
  const HWND foreground = previousForeground_ && IsWindow(previousForeground_) ? previousForeground_ : GetForegroundWindow();
  const DWORD currentThread = GetCurrentThreadId();
  const DWORD foregroundThread = foreground ? GetWindowThreadProcessId(foreground, nullptr) : 0;
  const bool attached = foregroundThread && foregroundThread != currentThread &&
                        AttachThreadInput(currentThread, foregroundThread, TRUE);
  if (fullscreen_) SetWindowPos(hwnd_, HWND_TOPMOST, fullscreenRect_.left, fullscreenRect_.top, fullscreenRect_.right - fullscreenRect_.left,
                                fullscreenRect_.bottom - fullscreenRect_.top, SWP_SHOWWINDOW);
  BringWindowToTop(hwnd_);
  SetForegroundWindow(hwnd_);
  SetActiveWindow(hwnd_);
  SetFocus(hwnd_);  // keys (F2 stats, Esc) go to the app, not the browser or console
  if (attached) AttachThreadInput(currentThread, foregroundThread, FALSE);
}

void Presenter::createDevice(int pageW, int pageH) {
  pageW_ = pageW;
  pageH_ = pageH;
  D3D_FEATURE_LEVEL fl{};
  // Same GPU as Chromium (see highPerformanceAdapter), so its shared textures never cross adapters.
  ComPtr<IDXGIAdapter> chosen;
  LUID luid{};
  ComPtr<IDXGIFactory4> f4;
  if (highPerformanceAdapter(&luid) && SUCCEEDED(CreateDXGIFactory1(IID_PPV_ARGS(&f4)))) f4->EnumAdapterByLuid(luid, IID_PPV_ARGS(&chosen));
  check(D3D11CreateDevice(chosen.Get(), chosen ? D3D_DRIVER_TYPE_UNKNOWN : D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0,
                          D3D11_SDK_VERSION, &dev_, &fl, &ctx_),
        "D3D11CreateDevice");
  check(dev_.As(&dev1_), "ID3D11Device1");
  ComPtr<IDXGIDevice> dxgiDev;
  dev_.As(&dxgiDev);
  ComPtr<IDXGIAdapter> adapter;
  dxgiDev->GetAdapter(&adapter);
  DXGI_ADAPTER_DESC ad{};
  adapter->GetDesc(&ad);
  LOGI("[host] GPU %s", narrow(ad.Description).c_str());
  ComPtr<IDXGIFactory2> factory;
  check(adapter->GetParent(IID_PPV_ARGS(&factory)), "DXGI factory");

  DXGI_SWAP_CHAIN_DESC1 sd{};
  sd.Width = backW_ = clientW_;
  sd.Height = backH_ = clientH_;
  sd.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
  sd.SampleDesc = {1, 0};
  sd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  sd.BufferCount = 3;  // 2 buffers turned single late frames into 33 ms stalls on a 3D display
  sd.SwapEffect = DXGI_SWAP_EFFECT_FLIP_DISCARD;
  sd.Scaling = DXGI_SCALING_STRETCH;
  // A waitable chain lets the main loop sleep until the display takes a frame or a tracker pass ends; Present(1) alone
  // would block it for a whole vsync. Without the flag the loop falls back to blocking in Present.
  sd.Flags = swapFlags_ = waitable ? DXGI_SWAP_CHAIN_FLAG_FRAME_LATENCY_WAITABLE_OBJECT : 0;
  if (FAILED(factory->CreateSwapChainForHwnd(dev_.Get(), hwnd_, &sd, nullptr, nullptr, &swap_))) {
    sd.Flags = swapFlags_ = 0;
    check(factory->CreateSwapChainForHwnd(dev_.Get(), hwnd_, &sd, nullptr, nullptr, &swap_), "swapchain");
  }
  if (swapFlags_) {
    ComPtr<IDXGISwapChain2> swap2;
    if (SUCCEEDED(swap_.As(&swap2)) && SUCCEEDED(swap2->SetMaximumFrameLatency(1))) frameWaitable_ = swap2->GetFrameLatencyWaitableObject();
  }
  factory->MakeWindowAssociation(hwnd_, DXGI_MWA_NO_ALT_ENTER);
  // Latency: let the GPU queue at most one frame ahead of the display.
  if (ComPtr<IDXGIDevice1> d1; SUCCEEDED(dev_.As(&d1))) d1->SetMaximumFrameLatency(1);
  ComPtr<ID3D11Texture2D> back;
  check(swap_->GetBuffer(0, IID_PPV_ARGS(&back)), "back buffer");
  check(dev_->CreateRenderTargetView(back.Get(), nullptr, &backRtv_), "back buffer RTV");

  auto compile = [&](const char* entry, const char* target) {
    ComPtr<ID3DBlob> blob, err;
    if (FAILED(D3DCompile(kBlitHlsl, strlen(kBlitHlsl), "blit", nullptr, nullptr, entry, target, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0,
                          &blob, &err)))
      throw std::runtime_error(std::string("shader ") + entry + ": " + (err ? (const char*)err->GetBufferPointer() : "?"));
    return blob;
  };
  auto vsb = compile("VSBlit", "vs_5_0"), psb = compile("PSBlit", "ps_5_0");
  check(dev_->CreateVertexShader(vsb->GetBufferPointer(), vsb->GetBufferSize(), nullptr, &vs_), "VS");
  check(dev_->CreatePixelShader(psb->GetBufferPointer(), psb->GetBufferSize(), nullptr, &ps_), "PS");
  D3D11_SAMPLER_DESC smp{};
  smp.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR;  // halves each eye horizontally: 2W x H -> W x H
  smp.AddressU = smp.AddressV = smp.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
  smp.MaxLOD = D3D11_FLOAT32_MAX;
  check(dev_->CreateSamplerState(&smp, &sampler_), "sampler");
  D3D11_RASTERIZER_DESC rd{};
  rd.FillMode = D3D11_FILL_SOLID;
  rd.CullMode = D3D11_CULL_NONE;
  check(dev_->CreateRasterizerState(&rd, &raster_), "rasterizer");
}

void Presenter::setPageSize(int pageW, int pageH) {
  if (pageW == pageW_ && pageH == pageH_) return;
  pageW_ = pageW;
  pageH_ = pageH;
  page_.Reset();
  pageSrv_.Reset();
  texW_ = texH_ = 0;
  if (timing_) timing_->image = {};
  LOGI("[host] page size now %dx%d, waiting for the first frame", pageW, pageH);
}

void Presenter::ensurePageTexture(DXGI_FORMAT fmt) {
  if (page_ && fmt == pageFormat_ && texW_ == pageW_ && texH_ == pageH_) return;
  D3D11_TEXTURE2D_DESC td{};
  td.Width = pageW_;
  td.Height = pageH_;
  td.MipLevels = 1;
  td.ArraySize = 1;
  td.Format = fmt;
  td.SampleDesc = {1, 0};
  td.BindFlags = D3D11_BIND_SHADER_RESOURCE;
  if (timing_) timing_->image = {};
  page_.Reset();
  pageSrv_.Reset();
  check(dev_->CreateTexture2D(&td, nullptr, &page_), "page texture");
  check(dev_->CreateShaderResourceView(page_.Get(), nullptr, &pageSrv_), "page SRV");
  pageFormat_ = fmt;
  texW_ = pageW_;
  texH_ = pageH_;
  LOGI("[host] page texture %dx%d, DXGI format %d", pageW_, pageH_, (int)fmt);
}

void Presenter::setHandTimeline(handtimeline::Trace* timeline) {
  try { timing_ = std::make_unique<TimelineState>(); timeline_ = timeline; }
  catch (...) { timeline->drop(handtimeline::paint); }
}

void Presenter::copySharedTexture(HANDLE handle) {
  uint32_t paintId = 0;
  if (timing_ && timeline_->active()) {
    paintId = ++timing_->paintId;
    timeline_->put({handtimeline::paint, paintId, 0, 0, 0, channel::hostTimeMs()});
  }
  // CEF pools these textures: reopen on every callback and copy before returning.
  ComPtr<ID3D11Texture2D> src;
  if (!handle || FAILED(dev1_->OpenSharedResource1(handle, IID_PPV_ARGS(&src)))) {
    if (++openFailures_ <= 3) LOGI("[host] cannot open Chromium's shared texture");
    return;
  }
  D3D11_TEXTURE2D_DESC sd{};
  src->GetDesc(&sd);
  // After a page resize Chromium still paints a few frames of the old size: not shown.
  if (!page_ && ((int)sd.Width != pageW_ || (int)sd.Height != pageH_)) return;
  ensurePageTexture(sd.Format);
  if ((int)sd.Width == pageW_ && (int)sd.Height == pageH_) {
    ctx_->CopyResource(page_.Get(), src.Get());
  } else {
    D3D11_BOX box{0, 0, 0, (std::min)(sd.Width, (UINT)pageW_), (std::min)(sd.Height, (UINT)pageH_), 1};
    ctx_->CopySubresourceRegion(page_.Get(), 0, 0, 0, 0, src.Get(), 0, &box);
  }
  uint32_t copyId = 0;
  if (paintId) {
    copyId = ++timing_->copyId;
    bracketTimelineCopy(copyId);
  }
  queuePageFrame();
  ctx_->Flush();
  displayDelay_.copied(channel::hostTimeMs());
  if (copyId) {
    timing_->image = handtimeline::ImageCopy::submitted(copyId, sd.Width, sd.Height, pageW_, pageH_);
    timeline_->put({handtimeline::copy, copyId, paintId, timing_->image.whole, 0, channel::hostTimeMs()});
  }
  tapPage();
  frames_++;
  sharedFrames_++;
}

void Presenter::copySoftwareFrame(const void* bgra, int w, int h) {
  if (w != pageW_ || h != pageH_) return;  // old size after a resize (or a mismatch): not shown
  ensurePageTexture(DXGI_FORMAT_B8G8R8A8_UNORM);
  if (timing_) timing_->image = {};
  ctx_->UpdateSubresource(page_.Get(), 0, nullptr, bgra, (UINT)w * 4, 0);
  queuePageFrame();
  displayDelay_.copied(channel::hostTimeMs());
  tapPage();
  frames_++;
  softwareFrames_++;
}

void Presenter::resizeBackBuffer() {
  if (!swap_ || clientW_ <= 0 || clientH_ <= 0 || (backW_ == clientW_ && backH_ == clientH_)) return;
  ctx_->OMSetRenderTargets(0, nullptr, nullptr);
  backRtv_.Reset();
  if (timing_) timing_->presents.disjoint();
  displayDelay_.disjoint();
  check(swap_->ResizeBuffers(0, clientW_, clientH_, DXGI_FORMAT_UNKNOWN, swapFlags_), "resize swapchain");
  Microsoft::WRL::ComPtr<ID3D11Texture2D> back;
  check(swap_->GetBuffer(0, IID_PPV_ARGS(&back)), "resized back buffer");
  check(dev_->CreateRenderTargetView(back.Get(), nullptr, &backRtv_), "resized back buffer RTV");
  backW_ = clientW_;
  backH_ = clientH_;
}

double Presenter::refreshMs() const {
  MONITORINFOEXW mi{};
  mi.cbSize = sizeof(mi);
  DEVMODEW mode{};
  mode.dmSize = sizeof(mode);
  // dmDisplayFrequency is 0 or 1 when the driver does not report one.
  if (hwnd_ && GetMonitorInfoW(MonitorFromWindow(hwnd_, MONITOR_DEFAULTTONEAREST), &mi) &&
      EnumDisplaySettingsW(mi.szDevice, ENUM_CURRENT_SETTINGS, &mode) && mode.dmDisplayFrequency > 1)
    return 1000.0 / mode.dmDisplayFrequency;
  return 1000.0 / 60;
}

void Presenter::present() {
  resizeBackBuffer();
  const float clear[4] = {0, 0, 0, 1};
  ctx_->ClearRenderTargetView(backRtv_.Get(), clear);
  if (pageSrv_) {
    ID3D11RenderTargetView* rtv = backRtv_.Get();
    ctx_->OMSetRenderTargets(1, &rtv, nullptr);
    const int w = leftHalf ? (std::max)(1, clientW_ / 2) : (std::max)(1, clientW_);
    D3D11_VIEWPORT vp{0, 0, (float)w, (float)(std::max)(1, clientH_), 0, 1};
    ctx_->RSSetViewports(1, &vp);
    ctx_->IASetInputLayout(nullptr);
    ctx_->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
    ctx_->VSSetShader(vs_.Get(), nullptr, 0);
    ctx_->PSSetShader(ps_.Get(), nullptr, 0);
    ID3D11ShaderResourceView* srv = pageSrv_.Get();
    ctx_->PSSetShaderResources(0, 1, &srv);
    ID3D11SamplerState* s = sampler_.Get();
    ctx_->PSSetSamplers(0, 1, &s);
    ctx_->RSSetState(raster_.Get());
    ctx_->Draw(3, 0);
    ID3D11ShaderResourceView* none = nullptr;
    ctx_->PSSetShaderResources(0, 1, &none);
  }
  measureDisplay(timing_ && timeline_->active() ? tracedPresent(false) : swap_->Present(presentInterval, 0), true);
}

std::string Presenter::presentationMode() const {
  ComPtr<IDXGISwapChainMedia> media;
  DXGI_FRAME_STATISTICS_MEDIA stats{};
  if (!swap_ || FAILED(swap_.As(&media)) || FAILED(media->GetFrameStatisticsMedia(&stats))) return "unavailable";
  switch (stats.CompositionMode) {
    case DXGI_FRAME_PRESENTATION_MODE_COMPOSED: return "composed";
    case DXGI_FRAME_PRESENTATION_MODE_OVERLAY: return "overlay";
    case DXGI_FRAME_PRESENTATION_MODE_NONE: return "none (direct flip)";
    case DXGI_FRAME_PRESENTATION_MODE_COMPOSITION_FAILURE: return "composition failure";
    default: return "unknown " + std::to_string(int(stats.CompositionMode));
  }
}

void Presenter::measureDisplay(HRESULT result, bool page) {
  UINT count = 0;
  if (page && result == S_OK && SUCCEEDED(swap_->GetLastPresentCount(&count))) displayDelay_.presented(count);
  DXGI_FRAME_STATISTICS stats{};
  const auto hr = swap_->GetFrameStatistics(&stats);
  if (hr == DXGI_ERROR_FRAME_STATISTICS_DISJOINT) displayDelay_.disjoint();
  if (hr != S_OK || stats.SyncQPCTime.QuadPart <= 0 || !stats.PresentCount) return;
  static const double msPerTick = [] {
    LARGE_INTEGER freq{};
    QueryPerformanceFrequency(&freq);
    return 1000.0 / double(freq.QuadPart);
  }();
  displayDelay_.synced(stats.PresentCount, double(stats.SyncQPCTime.QuadPart) * msPerTick);
}

void Presenter::setPageFrameDone(std::function<void(const XrbPageFrameDoneV1&)> deliver) {
  pageFrames_ = deliver ? std::make_unique<pageturn::Frames>(std::move(deliver)) : nullptr;
  for (auto& q : pageQueries_) q.Reset();
}

// The query sits right after the frame's copy on the context, so it ends when the copy has run. Its slot is the frame id
// modulo the queue's capacity: the queue evicts the oldest frame before a newer one could reuse its slot.
void Presenter::queuePageFrame() {
  if (!pageFrames_) return;
  const uint32_t id = pageFrames_->submit(channel::hostTimeMs(), startedAfterPass_.exchange(false));
  auto& query = pageQueries_[id % pageturn::kCapacity];
  const D3D11_QUERY_DESC spec{D3D11_QUERY_EVENT, 0};
  if (!query && FAILED(dev_->CreateQuery(&spec, &query))) return;  // reported LOST by poll
  ctx_->End(query.Get());
}

void Presenter::pollPageFrames() {
  if (!pageFrames_) return;
  pageFrames_->poll(channel::hostTimeMs(), [&](uint32_t id) {
    auto& query = pageQueries_[id % pageturn::kCapacity];
    if (!query) return pageturn::Probe::failed;
    BOOL done = FALSE;
    const auto hr = ctx_->GetData(query.Get(), &done, sizeof(done), 0);
    if (FAILED(hr)) return pageturn::Probe::failed;
    return hr == S_OK && done ? pageturn::Probe::done : pageturn::Probe::pending;
  });
}

void Presenter::bracketTimelineCopy(uint32_t copyId) {
  pollTimelineCopies();
  for (auto& slot : timing_->copies) {
    if (slot.id) continue;
    const D3D11_QUERY_DESC spec{D3D11_QUERY_EVENT, 0};
    if (!slot.query && FAILED(dev_->CreateQuery(&spec, &slot.query))) break;
    ctx_->End(slot.query.Get());
    slot.id = copyId;
    return;
  }
  timeline_->drop(handtimeline::complete);
}

void Presenter::pollTimelineCopies() {
  for (auto& slot : timing_->copies) {
    if (!slot.id) continue;
    BOOL done = FALSE;
    const auto hr = ctx_->GetData(slot.query.Get(), &done, sizeof(done), D3D11_ASYNC_GETDATA_DONOTFLUSH);
    if (hr == S_OK && done) {
      timeline_->put({handtimeline::complete, slot.id, 0, 0, 0, channel::hostTimeMs()});
      slot.id = 0;
    } else if (FAILED(hr)) {
      timeline_->drop(handtimeline::complete);
      slot = {};
    }
  }
}

HRESULT Presenter::tracedPresent(bool black) {
  const uint32_t id = ++timing_->presentId;
  const auto image = black ? handtimeline::ImageCopy{} : timing_->image;
  const double start = channel::hostTimeMs();
  const auto result = swap_->Present(presentInterval, 0);
  const double end = channel::hostTimeMs();
  timeline_->put({handtimeline::present, id, image.id, image.whole, static_cast<uint32_t>(result), start, end});
  pollTimelineCopies();
  UINT count = 0;
  if (result == S_OK && SUCCEEDED(swap_->GetLastPresentCount(&count))) timing_->presents.present(count, id);
  DXGI_FRAME_STATISTICS stats{};
  const auto hr = swap_->GetFrameStatistics(&stats);
  if (hr == DXGI_ERROR_FRAME_STATISTICS_DISJOINT) timing_->presents.disjoint();
  if (hr != S_OK || stats.SyncQPCTime.QuadPart <= 0 || !stats.PresentCount) return result;
  const auto matched = timing_->presents.take(stats.PresentCount);
  if (!matched) return result;
  LARGE_INTEGER freq{};
  if (!QueryPerformanceFrequency(&freq)) return result;
  const double qpcMs = stats.SyncQPCTime.QuadPart * (1000.0 / freq.QuadPart);
  timeline_->put({handtimeline::sync, matched, stats.PresentCount, stats.PresentRefreshCount, stats.SyncRefreshCount, qpcMs, end});
  return result;
}

void Presenter::setPageTap(std::function<bool(const TapFrame&)> sink) {
  if (!sink) drainPageTap(true);
  tap_ = std::move(sink);
  for (auto& slot : tapSlots_) slot.full = false;
  tapNext_ = tapOldest_ = 0;
  tapLastMs_ = -1e9;
  // The page already drawn is the clip's first frame: an app that never repaints would otherwise record nothing.
  if (tap_) tapPage();
}

void Presenter::tapPage() {
  if (!tap_ || !page_) return;
  drainPageTap(false);
  if (!tap_) return;
  const double now = channel::hostTimeMs();
  if (now - tapLastMs_ < 1000.0 / 30 * 0.9) return;
  TapSlot& slot = tapSlots_[tapNext_];
  if (slot.full) return;  // the encoder is behind: this frame is dropped, never queued without bound
  D3D11_TEXTURE2D_DESC d{};
  page_->GetDesc(&d);
  if (d.Format != DXGI_FORMAT_B8G8R8A8_UNORM && d.Format != DXGI_FORMAT_R8G8B8A8_UNORM) return;
  if (!slot.texture || slot.width != (int)d.Width || slot.height != (int)d.Height || slot.format != d.Format) {
    d.BindFlags = 0;
    d.MiscFlags = 0;
    d.Usage = D3D11_USAGE_STAGING;
    d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
    slot.texture.Reset();
    if (FAILED(dev_->CreateTexture2D(&d, nullptr, &slot.texture))) return;
    slot.width = (int)d.Width;
    slot.height = (int)d.Height;
    slot.format = d.Format;
  }
  ctx_->CopyResource(slot.texture.Get(), page_.Get());
  slot.timeMs = now;
  slot.full = true;
  tapLastMs_ = now;
  tapNext_ = (tapNext_ + 1) % tapSlots_.size();
}

void Presenter::drainPageTap(bool wait) {
  while (tapSlots_[tapOldest_].full) {
    TapSlot& slot = tapSlots_[tapOldest_];
    D3D11_MAPPED_SUBRESOURCE map{};
    const HRESULT hr = ctx_->Map(slot.texture.Get(), 0, D3D11_MAP_READ, wait ? 0 : D3D11_MAP_FLAG_DO_NOT_WAIT, &map);
    if (hr == DXGI_ERROR_WAS_STILL_DRAWING) break;
    if (SUCCEEDED(hr)) {
      if (tap_ && !tap_({static_cast<const uint8_t*>(map.pData), (int)map.RowPitch, slot.width, slot.height, slot.format == DXGI_FORMAT_B8G8R8A8_UNORM, slot.timeMs})) tap_ = nullptr;
      ctx_->Unmap(slot.texture.Get(), 0);
    }
    slot.full = false;
    tapOldest_ = (tapOldest_ + 1) % tapSlots_.size();
  }
}

bool Presenter::savePagePng(const std::wstring& path, bool keepAlpha) {
  if (!page_) return false;
  D3D11_TEXTURE2D_DESC d{};
  page_->GetDesc(&d);
  if (d.Format != DXGI_FORMAT_B8G8R8A8_UNORM && d.Format != DXGI_FORMAT_R8G8B8A8_UNORM) return false;
  d.BindFlags = 0;
  d.MiscFlags = 0;
  d.Usage = D3D11_USAGE_STAGING;
  d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
  ComPtr<ID3D11Texture2D> staging;
  if (FAILED(dev_->CreateTexture2D(&d, nullptr, &staging))) return false;
  ctx_->CopyResource(staging.Get(), page_.Get());
  D3D11_MAPPED_SUBRESOURCE map{};
  if (FAILED(ctx_->Map(staging.Get(), 0, D3D11_MAP_READ, 0, &map))) return false;
  CoInitializeEx(nullptr, COINIT_MULTITHREADED);
  bool ok = false;
  ComPtr<IWICImagingFactory> wic;
  ComPtr<IWICStream> stream;
  ComPtr<IWICBitmapEncoder> enc;
  ComPtr<IWICBitmapFrameEncode> frame;
  if (SUCCEEDED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic))) &&
      SUCCEEDED(wic->CreateStream(&stream)) && SUCCEEDED(stream->InitializeFromFilename(path.c_str(), GENERIC_WRITE)) &&
      SUCCEEDED(wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &enc)) &&
      SUCCEEDED(enc->Initialize(stream.Get(), WICBitmapEncoderNoCache)) && SUCCEEDED(enc->CreateNewFrame(&frame, nullptr)) &&
      SUCCEEDED(frame->Initialize(nullptr)) && SUCCEEDED(frame->SetSize(d.Width, d.Height))) {
    WICPixelFormatGUID fmt = d.Format == DXGI_FORMAT_B8G8R8A8_UNORM ? GUID_WICPixelFormat32bppBGRA : GUID_WICPixelFormat32bppRGBA;
    frame->SetPixelFormat(&fmt);
    // Opaque copy by default: the page's alpha is not part of what the panel shows. With
    // keepAlpha, Chromium's premultiplied pixels become the straight alpha PNG expects.
    std::vector<uint8_t> row((size_t)d.Width * 4);
    ok = true;
    for (UINT y = 0; y < d.Height && ok; y++) {
      memcpy(row.data(), (const uint8_t*)map.pData + (size_t)y * map.RowPitch, row.size());
      for (UINT x = 0; x < d.Width; x++) {
        uint8_t* p = &row[x * 4];
        if (!keepAlpha) {
          p[3] = 255;
        } else if (p[3] > 0 && p[3] < 255) {
          for (int c = 0; c < 3; c++) p[c] = (uint8_t)(std::min)(255, p[c] * 255 / p[3]);
        }
      }
      ok = SUCCEEDED(frame->WritePixels(1, d.Width * 4, (UINT)row.size(), row.data()));
    }
    ok = ok && SUCCEEDED(frame->Commit()) && SUCCEEDED(enc->Commit());
  }
  ctx_->Unmap(staging.Get(), 0);
  return ok;
}

void Presenter::presentBlack() {
  resizeBackBuffer();
  const float black[4] = {0, 0, 0, 1};
  ctx_->ClearRenderTargetView(backRtv_.Get(), black);
  measureDisplay(timing_ && timeline_->active() ? tracedPresent(true) : swap_->Present(presentInterval, 0), false);
}

void Presenter::pumpMessages() {
  MSG msg;
  while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
}
