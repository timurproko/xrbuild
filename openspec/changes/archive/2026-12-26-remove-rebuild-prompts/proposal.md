## Why

Background rebuilds keep XR Build current, yet a saved setting still showed a Rebuild label, a Rebuild needed toast, locked Publish and Build, and a modal for Run preparation.

## What changes

- The status bar loses its Rebuild item; the Rebuild needed toasts and the lock go.
- Run, Build and Publish show their preparation step in their own control and open a dialog only on failure.
- A failed background job shows one toast and one Build failed status bar item that retries on a click.
- Progress text names the real step. Rebuild all, the app menu Rebuild, Update, Restart and desktop setup stay.
