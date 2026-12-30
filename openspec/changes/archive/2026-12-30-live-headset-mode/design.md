# Design

## Decisions

An eligible local Run selects an alpha-blend session even for saved VR, draws an opaque app background for VR, and exposes the real scene behind MR. Session type and appearance remain separate. Apps opting out of passthrough keep their own behavior.

The panel sends run- and document-scoped requests. The headset confirms only after a matching XR frame. A panel joining an in-flight switch follows that request rather than cancelling it. A reconciliation probe asks the current document to report its drawn appearance and may expire a specified unconfirmed request after the bounded wait; the panel does not infer a revert from a lost acknowledgment. A replacement document re-establishes the confirmed temporary appearance before another choice is enabled. Stop discards temporary state.

If AR is unsupported the session stays native VR and MR is unavailable. Refused or non-alpha AR entry does not silently change appearance: a deliberate headset press can start VR instead. Published and packaged pages do not consume local runtime overrides.

## Risk

Keeping VR in an AR session may affect compositor performance and battery consumption. A real headset comparison is still required.
