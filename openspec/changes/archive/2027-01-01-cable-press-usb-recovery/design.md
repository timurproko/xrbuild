# Design

The press keeps its fresh read and its offline reconnect. When Cable still has no headset and adb named no problem, the panel compares adb's inventory with Windows' USB list for the headset vendor, read with `Get-PnpDevice` as the headset connection check reads it. The list is read beside adb's reads because PowerShell is slow to start.

| Windows lists | Software recovery | Without it |
| --- | --- | --- |
| The debugging interface, working | Restart the host adb server, then read Cable again for a few seconds | Replug |
| The headset without its debugging interface | `adb usb` to a headset adb reaches over Wi-Fi | Turn on developer mode |
| Nothing present, or only functions with errors | `adb usb` to a headset adb reaches over Wi-Fi | Replug or another port |
| Unreadable | None | The existing not-detected line |

A Windows rescan or device restart needs an administrator (`pnputil /scan-devices` is refused in a standard session), so the press never tries one. A server restart drops every adb transport and client for a few seconds, and `adb usb` turns ADB over Wi-Fi off until the next Wi-Fi Play turns it on through the cable, so both run only when no Run, start, job or diagnostic test uses adb; otherwise the press says to press again when nothing is running. The result is decided by a fresh authorized inventory, never by a command's exit code.

Every press logs one line: adb's inventory with serials and addresses replaced by `USB 1` and `Wi-Fi 1`, whether that read started or replaced adb's server, `adb server-status` (version, USB backend and whether the panel's pinned adb runs the server), Windows' list cut to vendor, product and interface, the case, the action and the result.

An update restarts the panel as a detached process and leaves the adb server running; the pinned platform-tools have not changed version, and an adb client replaces a server of another protocol by itself. The logged server version and executable show any such state at the next press.
