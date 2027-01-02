## 1. Resumable voice model downloads

- [x] 1.1 Retry a dropped voice model download from the bytes received, checking the host's range answer, and keep the partial bytes for the next Download; cover a reset at the start and in the middle, a wrong range answer, cancel and a damaged or outdated partial file.

## 2. Failure reason in the Models row

- [x] 2.1 Keep the last download's short failure reason beside Download in the Models row until the next press, also after a page reload; cover it in the route and browser tests.
