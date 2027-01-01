## Design

The browser build records its admitted settings as before. Its concurrent-edit guard independently compares the saved manifest before and after the build, failing if the saved settings change or cannot be read.

Package graph traversal skips only the headset toolchain installation subtree. Other workspace package files remain in the graph and retain their existing readiness checks.

The embedded package check records the final job state and every job line on failure, or the request failure when no job can be started. It uses the same diagnostic redactor as Debug Tests. The preparation window shows the failed step and a bounded first sentence with paths removed; known actionable explanations retain their existing copy.
