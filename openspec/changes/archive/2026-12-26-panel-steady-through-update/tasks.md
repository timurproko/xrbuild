## 1. Keep stylesheets with the page they style

- [x] 1.1 Swap a changed stylesheet in place only when it changed alone, no page swap waits and no Update runs; otherwise take it with the page swap, and count a running Update as busy.
- [x] 1.2 Cover a stylesheet saved with a script, and then alone, while a dialog is open, and a stylesheet saved while an Update runs, in Chrome.

## 2. Close served files when the page leaves

- [x] 2.1 Send static files with `pipeline` so the file closes when the response ends early.
- [x] 2.2 Cover a client that leaves while a large file is sent.

## 3. Keep build freshness when files cannot be opened for now

- [x] 3.1 Read build inputs at most 32 at once, and fail the check on a read that fails only for the moment instead of counting it as the file's content or a missing receipt.
- [x] 3.2 Cover an unchanged app checked while the process is short of file handles.
