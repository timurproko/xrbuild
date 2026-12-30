# Tasks

## 1. A running headset session takes a new layer

- [x] 1.1 Make the session's layer again with the new Render scale and multisampling, on both layer paths, keeping the session, reference space and Foveation and releasing the old layer.
- [x] 1.2 Report the drawn layer only after it is made, with its scale and multisampling.

## 2. Headset Render changes the running app

- [x] 2.1 Keep Anti-aliasing and Render scale enabled during a Headset run and send each change to that run only.
- [x] 2.2 Show Refreshing on the changed control alone until the headset reports the new layer, at most 10 seconds.

## 3. The Headset Render variants check changes values while running

- [x] 3.1 Add a last part that changes Anti-aliasing and Render scale in one running copy and logs each reported layer with a verdict line.
