# Design: production Desktop delivered-input source

## Context and approved split

PR 189 already contains the broker/API scaffold. The coordinator approved making this PR the actual production native observation source with its real fixture; consumer-applied controls are a subsequent PR. Keep the existing single change ID. Enqueue, synthetic native-peer fixtures and legacy Pause echoes never prove document delivery or application.

## Decisions

### Authority and lifecycle

Core provisions a fresh private observer bootstrap only for managed Desktop launches. An optional bounded core-supplied route table includes exact root/approved-child URLs and enabled-kind/surface policy. Native checks actual browser/main-frame/document callbacks with the existing DocumentAuthority; private context nonces never become public source epochs. A renderer-context handshake prevents delayed old-context registration. Navigation, URL/child/policy changes, renderer loss and run/owner termination fence old publications/handles; unapproved routes and other frames get no producer. Clear bootstrap environment before child launches; no credential in page URLs, ordinary logs, descriptors or persisted files.

### Private delivered-event observation

Install a native-owned private observer factory before app scripts. Capture original listener methods and event accessors. Pass the native publisher as a private closure argument; no page-global publication function. Validate current CEF context and actual IPC sender/browser/frame/nonce/generation. Untrusted DOM dispatch and hand/replay-derived events are not physical evidence. Observe the document dispatch boundary, not the downstream interactor or CEF sends.

Complete app-window native absolute movement, all supported buttons, wheel, focus/capture-loss, key/character and IME forwarding. Preserve page coordinate mapping/viewport generation and event modifiers; unsupported relative/pointer-lock modes are explicit failures. Exclude shell shortcuts, disabled kinds and input outside the focused app. Focus loss publishes boundaries and leaves ordinary gaps, never an invented Pause/resume mode. No OS hook, pointer warp or global input injection.

Keyboard evidence separates physical code/key/location/repeat/modifiers from beforeinput intent, resulting input/edit/paste and composition phases. One bounded transaction identity and authoritative route prevents duplicate commits. Prevented or cancelled edits are not committed typing. Script-only field changes are not recovered by reading values. All typing is included without inspecting field types/security metadata or filtering text.

### Bounded authenticated transport and source readiness

Use a separate authenticated native observer socket with ordered source frames and consumption ACKs, reserving terminal/control capacity outside data backlog. Pin run, source and document epochs. Preserve original DOM clock mapping to shared native QPC, native observation time and panel arrival separately; bounded NTP mapping relates native QPC to panel time. Source per-kind sequence and document delivery ordinal remain distinct. Clock discontinuity, overflow or invalid input fails honestly; never truncate, silently coalesce releases/text, spill to disk or retry across retired epochs.

Bounds: 64 data records / 1 MiB per producer, 4 MiB broker aggregate payload, 8 handles, 32 descriptors, 256 digital state items, 120 KiB keyboard envelope, 64 KiB text, 16 KiB mouse envelope. Validate before copying; publish measured queue/callback evidence. Initial digital state stays explicitly unknown unless genuinely established. Listing/observing acquires no hardware or capture/replay reservation.

Observation availability means registered live current document plus valid source/mapping, including idle inputs. It does NOT mean capture readiness: publish captureReady:false and controls supported:false. Remove the provisional synthetic initial-ready requirement and receipt, rather than inventing native application evidence. The existing recorder continues to reject enabled digital kinds. The later controls PR adds real applied frontiers and readiness; this PR adds no control operation or visible UI.

### Tests and migration

Run actual native host build and a dedicated software-rendered windowless CEF executable using production HostRenderer/HostClient/observation code. The executable alone drives fixture-owned inputs; production has no test endpoint/flag. Connect its real authenticated socket through the ordinary broker and inspect actual document-generated events and edits. Cover source registration/idle, root/approved-child/replacement/foreign-frame fences, mouse/buttons/wheel/focus/capture, keys/text/preventDefault/composition, bounds/overflow/retirement and untrusted exclusions. Extend it for applied Pause only in the follow-up.

No tracker, physical display or OS injection is needed. Physical layouts/dead keys, IME candidate UI and real OS clipboard shortcuts remain explicit acceptance limits; synthetic paste notification traces do not certify actual clipboard delivery. Tests never inspect or overwrite the user's clipboard. Source data remains transient and unlogged. Clips may contain what was typed.

No file/settings/API-major migration or recorder UI change. Old hosts expose no compatible source; failures never prevent ordinary app input or acquire hardware. Run strict types, focused native/API/lifecycle/broker tests and relevant public-build/embedded-boundary checks, not the full root suite. Native skips are validation gaps, not passes.
