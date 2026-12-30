# Design

The selected connection owns a client generation; Cable selections invalidate the server's cached inventory. Application-owned mode changes invalidate Cable readings before and after the transition. A manual Cable refresh coalesces requests, reads current inventory, and may reconnect only the previously confirmed USB serial if it is the sole USB entry, is offline, and no Run or device job is active. The reconnect result is not proof: a subsequent authorized inventory decides the outcome. The action never restarts the server or changes device mode.

The existing neutral status pill is an accessible action for a disconnected Cable connection. It retains its place while refreshing and reports a result using the existing badge and notice treatments. WiFi and Dev server controls are unchanged. A missing USB row cannot be repaired by a serial reconnect; a real-device diagnostic remains necessary.
