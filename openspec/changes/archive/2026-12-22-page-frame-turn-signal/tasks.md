## 1. Interface

- [x] 1.1 Add `page_frame_done` and `XrbPageFrameDoneV1` to the plugin header and raise the ABI minor to 4.
- [x] 1.2 Accept input tables written before the new member.

## 2. Host

- [x] 2.1 Queue a D3D11 event query after each page frame copy, only while an input asks for the signal.
- [x] 2.2 Report frames in order with a 100 ms time limit and call each input from the main loop.

## 3. Tests and docs

- [x] 3.1 Test the order, the time limit, a failed query, overflow and the table size rule.
- [x] 3.2 Describe the callback in the debug guide.
- [x] 3.3 Run the real host with the test input opted in and check the ids, order and stop in its log.
