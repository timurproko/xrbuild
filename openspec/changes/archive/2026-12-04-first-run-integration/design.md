# Design

## Context

The shared optional-help declaration/view work needs a native-first landing: the released native parser rejects helpLink, and its trusted bridge has no external opener. See proposal.md for the narrowed scope. The native runner/store/picker/dialog/lifecycle already exist; production artifact/target enrollment intentionally remains fail-closed.

The initial native-help slice passed review with one host-parsing follow-up. Windows URI/IP routines and the shared WHATWG URL parser differ on uncommon Unicode and IPv4-in-IPv6 hosts. The shared validator must not be weakened to match a permissive native result.

## Goals / Non-Goals

**Goals:** accept the optional help field without changing omission behavior; preserve strict metadata and dialog ownership; open only the immutable host-declared HTTPS destination outside the host window; close native parser over-acceptance and retain conservative refusals.

**Non-goals:** shared view/style changes, no-Cancel/close semantics, new lifecycle behavior, package capability enrollment, Desktop/station/native-export activation, published-page admission or real installed-package certification. Those are explicitly deferred below.

## Decisions

### Exact optional data and conservative host validation

Accept only helpLink with text/url keys: nonblank plain caption through 40 UTF-16 code units, trimmed; absolute HTTPS URL through 2048 code units, retained unchanged. Repeat the shared lexical rejection of controls, unsafe whitespace/backslashes/quotes, malformed escapes and credentials. Validate IPv6 dotted-decimal tails without legacy leading-zero acceptance and apply UTS #46 domain validation with bidi/joiner checks before the existing Windows URI acceptance gate. Never resolve a host or fetch a URL during parsing.

Native acceptance is conservative: refuse anything the shared URL parser or the Windows URL boundary refuses. Uncommon host forms accepted by JS but rejected by Windows remain refused, with explicit corpus expectations rather than claims of exact cross-parser equivalence. System IDNA support is loaded only while validating a present help field, from the Windows system directory; unavailable support fails that optional declaration closed. No plugin path or ambient library discovery is involved. No helpLink means the new validation and system-library loading are not invoked.

Alternative rejected: treating Windows URI success alone as shared-parser equivalence, accepting malformed joiners or dotted IPv4 tails, relaxing JS validation, or broad ASCII-only filtering that unnecessarily drops ordinary international hostnames.

### No renderer target exists

The trusted bootstrap supplies openHelp() sending open-help with null. Existing browser/main-frame/document/renderer-process/nonce checks precede dispatch. Copy the native-validated URL once into host state. Reject non-null operands and absent help without opening anything; renderer JSON cannot replace that destination.

Production invokes Windows ShellExecuteW with the fixed open verb and separately passed immutable URL. It never uses a shell command, navigable href, app-window navigation or popup fallback. Normal browse/popup/subresource denials remain unchanged. The injected opener, forged-message probes and fixture-only bridge access are compiled out of the production host.

### Independent native regression and corpus evidence

Keep bounded data-only fixtures pinned to the reviewed shared validator, so native-first CI does not fetch or import an unmerged implementation. When a shared validator is available, the parity runner also checks its results against those recorded expectations. Extend the corpus with the reviewer's 463 cases, explicit conservative refusals and negative host forms, and assert that no native acceptance exceeds shared acceptance. Ordinary no-help declarations must compare equal before/after parsing, and the existing contained runner/store/dialog tests continue to exercise that path.

Real CEF tests record the exact external URL through an injected native opener, without opening a browser. They exercise absent help, renderer targets, stale nonce/session, wrong process/frame, a different actual browser, immutable metadata, unchanged host location and native popup/navigation denial. Fresh CEF-free and production-host builds avoid stale pooled output. Broad control-panel and Desktop suites run through the explicit full CI dispatch; local commands remain targeted under the shared delivery workflow.

## Risks / Trade-offs

- Different URL implementations disagree on rare host forms -> conservative native intersection, explicit retained-refusal expectations and no-over-acceptance corpus checks; do not claim perfect equivalence over every URL spelling.
- System IDNA support is missing or fails -> refuse the help-bearing declaration, never fall back to permissive parsing; declarations without help avoid this path entirely.
- Fixture mistaken for package release support -> retain audited-host/target/export refusals and record actual package integration as deferred.
- Renderer attempts to retarget an external request -> native immutable URL plus null operand and existing browser/frame/session fencing; no general opener is exposed.

## Migration Plan

Land this native slice before the shared optional-help view. Omitted help retains the existing declaration and runtime behavior; installing/picking/cancellation and resources are unchanged. Rollback removes native help acceptance/opening without touching user stores or production delivery gates. Never silently strip help from an opted-in declaration to bypass compatibility checks.

## Explicitly Deferred Follow-up Work

A new PR after this slice and the shared view merge owns the original outcomes 2–5:

1. Packaged no-Cancel/disabled-Install behavior and X/Escape/app-exit cancellation, with panel defaults and shared layout preserved. Anticipated shared files: packaged-setup.js, mesh-setup-view.js and deliberately reviewed prerequisite-resources.ts pins; no style redesign.
2. Reviewed final native artifacts plus Desktop/station-style target enrollment and final installed-path/hash readback in both Embed modes. The hand module remains local; online app-content admission comes from its separate owner.
3. Desktop-native export, with exact native/prerequisites destination proof, tool/config/launcher reconciliation and all existing branding/path/secret/integrity gates intact.
4. Real built neutral package and extracted native-export acceptance: missing/valid/tampered stores, acknowledged feature activation, cross-app reuse, Downloads/Documents filter/defaults, skeleton responsiveness and recoverable close/quit/crash paths.

Private station installers/hardware, other Windows accounts and proprietary archive accuracy require separately measured owner acceptance. This PR changes none of those paths and makes no package-delivery or no-Cancel claim.
