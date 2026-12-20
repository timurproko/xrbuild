## Design

A supervisor owns the selected public loopback port and forwards requests, event streams and WebSocket upgrades to one worker's private loopback listener. It preserves the public Host and Origin headers. A worker first scans plugin declarations without constructing plugin services or opening its listener; only activation starts services and listens.

A restart prepares the next worker while the old one continues serving. Once prepared, the front holds new requests and drains already admitted requests and handshakes. The old worker atomically rechecks its activity before taking the transfer lock. If unconfirmed work is active, the front resumes the old worker and retries. After the old worker has released its services and exited successfully, the replacement activates and the front releases held requests. A failed preparation leaves the old worker serving and reports the failure to its pages. A failed old-worker release prevents activation of the replacement.

The front retains the public process identity used by snapshot and shortcut checks during a warm switch. A confirmed restart may stop the work present at confirmation and live hand sessions; work admitted later still holds the switch unless confirmed. If a loaded front file changes, the front drains its worker and releases the port for a full restart instead. A snapshot wrapper keeps its lease and relaunches on exit 75; a shortcut uses the silent relauncher. Quit drains the front and its workers. The original direct-server launch helper remains available to embedded callers and tests.

## Validation

The Rebuild benchmark compares its cold process start with the observed interval between the last old and first replacement pings, and counts failed probes. Tests cover exclusive service ownership, failure recovery, HTTP requests, event-stream reconnection, public Origin checks, WebSocket upgrade forwarding and the snapshot entry point.
