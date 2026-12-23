## 1. Interface and host

- [x] 1.1 Append `after_hand_pass` and a reserved word to `XrbPageFrameDoneV1` and raise the ABI minor to 5.
- [x] 1.2 Mark each frame the host starts for a published hand pass and report it with the frame.

## 2. Tests and docs

- [x] 2.1 Test both values, the struct layout, the Render-floor frame and the publish-wait frame.
- [x] 2.2 Describe the field in the debug guide.
