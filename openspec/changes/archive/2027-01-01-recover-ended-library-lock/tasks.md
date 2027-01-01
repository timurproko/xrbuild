## 1. Implementation

- [x] 1.1 The library lock names its take and holder, and every locked operation passes its take
- [x] 1.2 Explicit recovery of that take reconciles the staged metadata and releases a lock whose local holder ended
- [x] 1.3 Live, foreign, unreadable and other-take locks are refused and left as they are
- [x] 1.4 Tests: a real process exit in Save's metadata stage, before and after the link, and each refusal
- [x] 1.5 Spec and README
