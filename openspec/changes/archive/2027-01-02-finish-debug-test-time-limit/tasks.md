## 1. Unattended Tracker tuning sweeps

- [x] 1.1 After the workspace's filtered, bounded sweep ships, replace the two over-limit tests with one-start batches in Debug Tests. Each batch consists of separately bounded cases, can stop between cases, and saves one result per engine.
- [x] 1.2 Remove the old duration exceptions, preserve the fresh-frames tests, and cover the catalog, batch stop and time-limit rule.

## 2. Turn wait measurement and timing evidence

- [x] 2.1 Use the same case runner for the two 60-second Turn wait measurements, keeping the warm-up, thermal target and verdict criteria.
- [x] 2.2 End each case within its budget, with no verdict if it times out. Cover case order, deadlines and incomplete measurements.
- [x] 2.3 Compare saved elapsed times with the estimates. Add a one-Play 40- versus 60-second comparison on both engines and save one timings-and-verdicts result. Include the completed case budget and a deliberate timeout with no verdict. The ordinary tests shorten only after a passing saved result.
