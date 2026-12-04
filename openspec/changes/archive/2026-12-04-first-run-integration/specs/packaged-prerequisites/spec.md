## ADDED Requirements

### Requirement: Optional help opens only the immutable host-declared HTTPS destination

The native parser SHALL accept optional helpLink only with bounded plain text and strict HTTPS validation. Host forms refused by the shared URL parser or Windows boundary SHALL be refused conservatively. The trusted dialog SHALL request help without a target operand; the host SHALL open only its immutable declared URL in the default system browser. Absent help and foreign, stale or malformed requests SHALL grant no opening authority. Navigation and popup restrictions SHALL remain intact.

#### Scenario: Declared link
- **WHEN** the current trusted dialog activates an optional valid help link
- **THEN** an injected opener receives exactly the immutable host-declared HTTPS URL, and production opens it externally rather than navigating the host window or creating a host popup

#### Scenario: Strict native and shared validation
- **WHEN** help metadata exceeds the shared bounds or contains unknown keys, markup/control caption text, a relative or non-HTTPS URL, credentials, whitespace, backslashes, controls or malformed escapes
- **THEN** the native parser rejects it and no browser operation is invoked

#### Scenario: Uncommon malformed or unsupported host
- **WHEN** a help URL contains an invalid domain joiner, a leading-zero IPv4 component inside an IPv6 literal or another host form refused at either validation boundary
- **THEN** native parsing refuses it without network lookup, including conservative refusal of JS-accepted forms that Windows cannot admit safely

#### Scenario: Missing link or forged renderer target
- **WHEN** help is absent or a renderer sends a URL, a non-null target operand or a request from a foreign/stale frame
- **THEN** the operation opens nothing, cannot replace the declaration and cannot bypass ordinary navigation or popup restrictions

#### Scenario: Declaration without help remains unchanged
- **WHEN** an existing declaration omits helpLink
- **THEN** parsing returns the same declaration without adding help fields or invoking help-specific system support, and its picker, install, cancel/hide and startup behavior remain unchanged
