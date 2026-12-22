## 1. Finish running requests when the panel server closes

- [x] 1.1 Keep every running request handler with its request, and wait for running changes before the panel closes its services.
- [x] 1.2 Wait for every handler still running after the panel is disposed, before close resolves, each wait within the shutdown limit.
- [x] 1.3 Cover a save whose page disconnected and a request held past the shutdown limit against the real panel server.
