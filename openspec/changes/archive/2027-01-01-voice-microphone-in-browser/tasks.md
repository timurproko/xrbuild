## 1. Microphone in Browser runs

- [x] 1.1 A Browser run of an app declaring Voice Assistant lets its own dev origin ask for the microphone, and other apps stay refused
- [x] 1.2 Test: in Chrome with its fake microphone, a voice app is asked and then granted; an app without the declaration is refused
- [x] 1.3 Test: the launch marks the wrapper for a voice app only

## 2. Commands model status

- [x] 2.1 The developer view shows each change of the commands model's status, including ready and failed
- [x] 2.2 Test: with the model files missing, the developer view goes from loading to failed on its own
