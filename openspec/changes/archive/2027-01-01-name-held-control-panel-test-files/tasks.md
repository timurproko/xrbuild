## 1. File deadline until Node has finished with the file

- [x] 1.1 The control-panel file deadline runs until Node's test runner has finished with the file and ends and names the processes a file left holding its output; a test covers a detached child holding a file's output

## 2. Step limit below the job limit

- [x] 2.1 Each control-panel group's test step stops at 26 minutes, under the 30-minute job limit, so a stalled group keeps its log and uploads its failed tests

## 3. Run marker

- [x] 3.1 A test run records its test process in its run marker while another process reads that marker, instead of failing with EPERM; a test holds the marker open during the record
