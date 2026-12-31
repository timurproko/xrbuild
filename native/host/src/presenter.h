#pragma once
// The host's window and D3D11 output. Chromium's frame (for a stereo display 2 eyes side by side,
// e.g. 7680x2160) is copied into a page texture and drawn into a 3-buffer flip swapchain on the
// display's monitor (half side-by-side, 3840x2160); a 3D display's runtime turns that into its image.
#include <windows.h>
#include <d3d11_1.h>
#include <dxgi1_2.h>
#include <wrl/client.h>

#include <atomic>
#include <functional>
#include <string>

#include "native_input.h"
#include "display_delay.h"
#include "hand_timeline.h"
#include "page_frame_turn.h"

class Presenter {
 public:
  ~Presenter();

  // Mouse (move, buttons, wheel) in window client pixels; the host maps it onto the page.
  std::function<void(const nativeinput::MouseInput&)> onMouse;
  // IME composition messages; true when the page consumed them (no default composition window/IME chars).
  std::function<bool(UINT msg, WPARAM w, LPARAM l)> onIme;
  std::function<void(bool)> onFocus;
  std::function<void()> onCaptureLost;
  std::function<void()> onQuit;
  std::function<void()> onResize;
  // Keyboard messages for the page (WM_KEYDOWN / WM_KEYUP / WM_CHAR and their SYS variants).
  std::function<void(UINT msg, WPARAM w, LPARAM l)> onKey;
  // On a 3D display the system cursor would be woven like the picture and appear in the
  // wrong place for each eye; the page draws its own cursor instead.
  bool hideCursor = false;
  bool hidden = false;  // never shown (offscreen renders such as --render-icon)
  // The app's icons, set before createWindow: the window is created with them (class and WM_SETICON), so its taskbar
  // button never shows a blank placeholder before a later icon arrives.
  HICON iconBig = nullptr;
  HICON iconSmall = nullptr;
  // For displays with XrbDisplayInfo::mono_left_half: with stereo off their runtime shows the
  // LEFT half of the presented frame stretched over the panel, as it would show the left eye. The mono
  // page is therefore drawn into the left half of the window (right half black), stretched back to full width.
  bool leftHalf = false;

  // fullscreen: borderless popup over `rect`; else a normal window centered on that monitor
  // when windowedOnMonitor is set, with the requested client size where it fits.
  // With holdWindow set it stays unseen until showWindow(), so its screen can be checked first.
  void createWindow(const RECT& rect, bool fullscreen, const wchar_t* title, bool windowedOnMonitor = false,
                    int windowW = 0, int windowH = 0);
  bool holdWindow = false;
  void showWindow();
  void createDevice(int pageW, int pageH);
  // New page size (the view switched between side by side and mono): the old page texture goes,
  // frames of the old size are dropped and black is presented until a frame of the new size arrives.
  void setPageSize(int pageW, int pageH);
  bool hasPage() const { return page_ != nullptr; }  // a frame of the current page size was received
  HWND hwnd() const { return hwnd_; }
  int clientW() const { return clientW_; }
  int clientH() const { return clientH_; }

  // Called inside CEF's paint callbacks (render thread).
  void copySharedTexture(HANDLE handle);
  void setHandTimeline(handtimeline::Trace* timeline);
  // Reports each page frame's GPU copy as finished, or past pageturn::kTimeLimitMs (page_frame_done, ABI 1.4). Set from the
  // render thread; while empty no GPU query is made. Clear it before the receiver goes away.
  void setPageFrameDone(std::function<void(const XrbPageFrameDoneV1&)> deliver);
  // Reads the queries of the frames copied so far and reports the finished ones. Render thread, once per loop pass.
  void pollPageFrames();
  // The host just started a page frame (SendExternalBeginFrame); `afterHandPass` is whether it did so for a published hand pass.
  // The next copied frame carries it as after_hand_pass; a frame the host did not start carries 0. Any thread.
  void markStartedFrame(bool afterHandPass) { startedAfterPass_ = afterHandPass; }
  // A frame's copy is queued and not yet reported: the loop should look again soon, not at the next display slot.
  bool pageFramesWaiting() const { return pageFrames_ && pageFrames_->waiting() > 0; }
  void copySoftwareFrame(const void* bgra, int w, int h);
  bool hasFrame() const { return frames_ > 0; }

  // Signaled once per frame slot the display can take; null when the swap chain could not be made waitable. Each
  // signal is one Present: wait on it, then call present(), which then returns at once.
  HANDLE frameWaitable() const { return frameWaitable_; }
  // Set before createDevice(): make the swap chain waitable (see frameWaitable()).
  bool waitable = false;
  // The refresh period of the monitor the window is on, in ms; 1000/60 when Windows does not say.
  double refreshMs() const;
  // Sync interval of every Present: 1 waits for the display; 0 (next-refresh mode) replaces a picture still queued.
  UINT presentInterval = 1;
  // How the display takes the swap chain's newest frame, from DXGI's media statistics: composed, overlay or none (direct flip).
  std::string presentationMode() const;
  void present();  // draws the page texture to the back buffer and presents with vsync
  void presentBlack();
  // Saves the current page texture (both eyes side by side) as a PNG. For diagnostics.
  // keepAlpha: write the page's transparency (straight alpha), else an opaque image.
  bool savePagePng(const std::wstring& path, bool keepAlpha = false);
  // One page frame handed to the video tap: BGRA or RGBA rows as the page texture holds them, at host-clock `timeMs`.
  struct TapFrame { const uint8_t* pixels; int pitch, width, height; bool bgra; double timeMs; };
  // Starts (or, with an empty sink, ends) a tap on the page texture for video. Each page frame is copied on the GPU into a
  // small ring of staging textures and read back once its copy finished, so reading never stalls the GPU. `sink` returns
  // false when it wants no more frames. Render thread only.
  void setPageTap(std::function<bool(const TapFrame&)> sink);
  // Hands the sink every frame whose copy is done; with `wait`, also the ones still copying.
  void drainPageTap(bool wait);
  void pumpMessages();
  void closeWindow();  // destroy native parent while CEF child-window observers are still alive

  long long sharedFrames() const { return sharedFrames_; }
  long long softwareFrames() const { return softwareFrames_; }
  // Copy-to-vblank median and the newest copy times, for channel::kDisplay. Render thread.
  displaydelay::Payload displayTiming(bool hostFrames) const { return displayDelay_.payload(hostFrames); }

 private:
  bool fullscreen_ = false;
  RECT fullscreenRect_{};
  bool releasingCapture_ = false;  // our own ReleaseCapture is not a capture loss
  static LRESULT CALLBACK wndProc(HWND, UINT, WPARAM, LPARAM);
  void ensurePageTexture(DXGI_FORMAT fmt);
  void resizeBackBuffer();
  HRESULT tracedPresent(bool black);
  // After every Present: which copy the page Present showed first, and which Present the newest vblank showed.
  void measureDisplay(HRESULT result, bool page);
  displaydelay::Meter displayDelay_;
  void pollTimelineCopies();
  void bracketTimelineCopy(uint32_t copyId);
  void queuePageFrame();
  void tapPage();
  struct TapSlot { Microsoft::WRL::ComPtr<ID3D11Texture2D> texture; double timeMs = 0; int width = 0, height = 0; DXGI_FORMAT format = DXGI_FORMAT_UNKNOWN; bool full = false; };
  std::function<bool(const TapFrame&)> tap_;
  std::array<TapSlot, 3> tapSlots_{};
  size_t tapNext_ = 0, tapOldest_ = 0;
  double tapLastMs_ = -1e9;
  handtimeline::Trace* timeline_ = nullptr;
  std::unique_ptr<pageturn::Frames> pageFrames_;
  std::atomic<bool> startedAfterPass_{false};
  std::array<Microsoft::WRL::ComPtr<ID3D11Query>, pageturn::kCapacity> pageQueries_{};
  struct CopyQuery { Microsoft::WRL::ComPtr<ID3D11Query> query; uint32_t id = 0; };
  // Allocate diagnostic state and GPU queries only on the opt-in path.
  struct TimelineState {
    std::array<CopyQuery, 16> copies{};
    handtimeline::PresentMatches presents;
    handtimeline::ImageCopy image{};
    uint32_t paintId = 0, copyId = 0, presentId = 0;
  };
  std::unique_ptr<TimelineState> timing_;
  HWND hwnd_ = nullptr;
  HANDLE frameWaitable_ = nullptr;
  UINT swapFlags_ = 0;
  RECT windowedRect_{};
  HWND previousForeground_ = nullptr;
  int clientW_ = 0, clientH_ = 0, backW_ = 0, backH_ = 0, pageW_ = 0, pageH_ = 0, texW_ = 0, texH_ = 0;
  long long frames_ = 0, sharedFrames_ = 0, softwareFrames_ = 0, openFailures_ = 0;
  Microsoft::WRL::ComPtr<ID3D11Device> dev_;
  Microsoft::WRL::ComPtr<ID3D11Device1> dev1_;
  Microsoft::WRL::ComPtr<ID3D11DeviceContext> ctx_;
  Microsoft::WRL::ComPtr<IDXGISwapChain1> swap_;
  Microsoft::WRL::ComPtr<ID3D11RenderTargetView> backRtv_;
  Microsoft::WRL::ComPtr<ID3D11Texture2D> page_, upload_;
  Microsoft::WRL::ComPtr<ID3D11ShaderResourceView> pageSrv_;
  Microsoft::WRL::ComPtr<ID3D11VertexShader> vs_;
  Microsoft::WRL::ComPtr<ID3D11PixelShader> ps_;
  Microsoft::WRL::ComPtr<ID3D11SamplerState> sampler_;
  Microsoft::WRL::ComPtr<ID3D11RasterizerState> raster_;
  DXGI_FORMAT pageFormat_ = DXGI_FORMAT_UNKNOWN;
};

// The discrete ("high performance") GPU on hybrid laptops. Both the host's D3D device and
// Chromium (--use-adapter-luid) must use it: otherwise Chromium renders on the iGPU.
bool highPerformanceAdapter(LUID* luid);
