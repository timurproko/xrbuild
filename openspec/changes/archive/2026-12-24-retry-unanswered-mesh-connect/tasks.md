## 1. The mesh client retries an unanswered connect

- [x] 1.1 Send `/connect` again with the same epoch after a timeout or transport failure, at once and then after 1, 2, 4 and 5 s pauses, until connected or closed; a reply stays final.
- [x] 1.2 Test the real managed gateway with the first connect's reply held past the client's limit, feeding recorded hand frames.
- [x] 1.3 Describe the retry in the mesh protocol document.
