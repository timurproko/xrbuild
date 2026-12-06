## 1. Development file changes use the existing Restart while stylesheet updates remain live

- [x] 1.1 Remove the file-change toast, Refresh action, automatic reload and their exclusive tracking/status code.
- [x] 1.2 Preserve shared asset-change events and stylesheet replacement, including load failure fallback.
- [x] 1.3 Remove obsolete notice tests and add no-toast/no-automatic-reload coverage for idle and busy pages.
- [x] 1.4 Update development documentation and the control-panel requirement delta.
- [x] 1.5 Reuse the status-bar Restart for assets a stylesheet swap cannot cover, preserving pending document state across polls and normal work blockers.
- [x] 1.6 Cover priority, early events, failed/unmatched CSS, and clearing after the existing explicit Restart loads fresh HTML and scripts.
