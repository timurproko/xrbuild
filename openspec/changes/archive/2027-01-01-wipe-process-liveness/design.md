## Context

Windows refuses to open an exited process whose handle another program still holds, so a kill probe cannot tell that
id from a running one. The scratch sweep already resolves such ids against the running processes. The explicit wipe
did not, so its runs were kept.

## Decision

One liveness check serves both the sweep and the wipe. A positive "no such process" means gone. An id the probe refuses
counts as running only when the running processes list it on Windows; elsewhere a refused id still counts as running.
A failed listing keeps the run.
